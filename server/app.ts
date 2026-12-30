import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { z } from "zod";
import type { ErrorRequestHandler, Request, Response } from "express";
import type { Backups } from "./backup.ts";
import type { Banco } from "./banco.ts";
import { rotasDeCategorias } from "./categorias.ts";
import { montarCsv } from "./csv.ts";
import { ErroDeUso } from "./erros.ts";
import { rotaDeGraficos } from "./graficos.ts";
import { corpoDaImportacao, rotasDeImportacao } from "./importar.ts";
import type { Pin } from "./pin.ts";
import { recorrentes } from "./recorrentes.ts";
import { esquemaCartao, esquemaConta, esquemaLancamento, esquemaPagamento, esquemaParcelas } from "../shared/tipos.ts";
import type {
  Cartao, Conta, DadosCartao, DadosConta, DadosLancamento, Fatura, FaturaDetalhada, Lancamento, Mes,
} from "../shared/tipos.ts";
import { datasDaFatura, faturaDaCompra, restante } from "../shared/cartao.ts";
import { dataDaParcela, dividirParcelas } from "../shared/parcelas.ts";
import { centavosParaCampo } from "../shared/dinheiro.ts";
import { dataLocal, dataValida, mesValido, somarMeses } from "../shared/datas.ts";

const CAMPOS = "id, tipo, valor, descricao, categoria_id AS categoriaId, conta_id AS contaId, conta_destino_id AS contaDestinoId, data, fatura, compra_id AS compraId, parcela, parcelas";

/** Conta ou cartão, como está no banco */
type LinhaConta = Conta & { tipo: "conta" | "cartao"; limite: number; fechamento: number; vencimento: number };

/** categoria, conta e conta de destino, na ordem das colunas */
const vinculos = (d: DadosLancamento) =>
  d.tipo === "transferencia" ? [null, d.contaId, d.contaDestinoId] : [d.categoriaId, d.contaId, null];

interface Opcoes { pastaTela?: string; hoje?: () => string; backups?: Backups; pin?: Pin }

const hostLocal = (host: string) => host === "localhost" || host === "127.0.0.1";

export function criarApp(db: Banco, { pastaTela, hoje = dataLocal, backups, pin }: Opcoes = {}) {
  const app = express();
  app.disable("x-powered-by");

  // Só atende pelo próprio computador ou pela rede privada do Tailscale.
  // Impede que um site malicioso aponte o domínio dele para este servidor.
  app.use((req, res, next) => {
    const host = req.hostname ?? "";
    // Origin vem do navegador: recusa também um comando enviado por outro site aberto nele.
    const origem = req.get("Origin");
    const de = origem === undefined ? host : URL.canParse(origem) ? new URL(origem).hostname : "";
    const mesmoSite = de === host || (hostLocal(de) && hostLocal(host));
    // O Tailscale marca o que chega pelo Funnel, que é aberto para a internet.
    const publico = req.get("Tailscale-Funnel-Request") !== undefined;
    if ((hostLocal(host) || host.endsWith(".ts.net")) && mesmoSite && !publico) return next();
    res.status(403).json({ erro: "Endereço não permitido" });
  });
  app.use("/api/importar", corpoDaImportacao);
  app.use(express.json({ limit: "50kb" }));
  app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  pin?.rotas(app); // antes das outras rotas: sem o PIN, nenhuma responde

  const buscar = (id: string) =>
    db.prepare(`SELECT ${CAMPOS} FROM lancamentos WHERE id = ? AND excluido_em IS NULL`).get(id) as Lancamento | undefined;

  /** `antes` é o lançamento em edição: ele pode continuar em uma conta que já foi arquivada. */
  function validar(corpo: unknown, antes?: Lancamento): DadosLancamento {
    const r = esquemaLancamento.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    const d = r.data;
    const contas = d.tipo === "transferencia" ? [d.contaId, d.contaDestinoId] : [d.contaId];
    const jaUsadas = antes ? [antes.contaId, antes.tipo === "transferencia" ? antes.contaDestinoId : ""] : [];
    for (const id of contas) {
      const conta = buscarConta(id);
      if (!conta) throw new ErroDeUso(400, "Conta não encontrada");
      if (conta.arquivada && !jaUsadas.includes(id)) throw new ErroDeUso(400, `A conta ${conta.nome} está arquivada`);
      if (conta.tipo === "cartao" && d.tipo === "entrada") throw new ErroDeUso(400, "No cartão só entram compras");
      if (conta.tipo === "cartao" && d.tipo === "transferencia") throw new ErroDeUso(400, "Para pagar o cartão, abra a fatura");
    }
    if (d.tipo === "transferencia") return d;
    const categoria = db.prepare("SELECT tipo, arquivado_em AS arquivada FROM categorias WHERE id = ? AND excluido_em IS NULL")
      .get(d.categoriaId) as { tipo: string; arquivada: string | null } | undefined;
    if (!categoria) throw new ErroDeUso(400, "Categoria não encontrada");
    if (categoria.arquivada && !(antes && antes.tipo !== "transferencia" && antes.categoriaId === d.categoriaId))
      throw new ErroDeUso(400, "Esta categoria está arquivada");
    if (categoria.tipo !== d.tipo) throw new ErroDeUso(400, "A categoria não combina com o tipo do lançamento");
    return d;
  }

  /** Quais linhas uma edição ou exclusão alcança: só o lançamento, ou a parcela e as próximas. */
  function alcance(l: Lancamento, escopo: unknown) {
    return l.compraId && escopo === "proximas"
      ? { filtro: "compra_id = ? AND parcela >= ?", valores: [l.compraId, l.parcela] }
      : { filtro: "id = ?", valores: [l.id] };
  }

  /** Fatura em que a compra entra, ou null se não for no cartão. */
  function faturaDe(d: DadosLancamento, antes?: Lancamento): string | null {
    const conta = buscarConta(d.contaId)!;
    if (conta.tipo !== "cartao") return null;
    if (antes?.fatura && antes.contaId === d.contaId && antes.data === d.data) return antes.fatura;
    return faturaDaCompra(d.data, conta.fechamento);
  }

  /** Contas e cartões com o saldo até a data informada. */
  function listarContas(ate: string): LinhaConta[] {
    const linhas = db.prepare(`
      SELECT c.id, c.nome, c.saldo_inicial AS saldoInicial, c.arquivado_em IS NOT NULL AS arquivada,
             c.tipo, c.limite, c.fechamento, c.vencimento,
             c.saldo_inicial + COALESCE((
               SELECT SUM(CASE WHEN l.tipo = 'entrada' OR l.conta_destino_id = c.id THEN l.valor ELSE -l.valor END)
               FROM lancamentos l
               WHERE l.excluido_em IS NULL AND l.data <= ? AND (l.conta_id = c.id OR l.conta_destino_id = c.id)
             ), 0) AS saldo
      FROM contas c WHERE c.excluido_em IS NULL ORDER BY c.criado_em, c.rowid`)
      .all(ate) as (Omit<LinhaConta, "arquivada"> & { arquivada: number })[];
    return linhas.map((c) => ({ ...c, arquivada: c.arquivada === 1 }));
  }
  const buscarConta = (id: string) => listarContas(hoje()).find((c) => c.id === id);

  /** Contas e cartões aparecem na mesma lista do formulário: o nome não pode se repetir entre eles. */
  function conferirNome(novo: string, id?: string) {
    const nome = novo.toLocaleLowerCase("pt-BR");
    const igual = listarContas(hoje()).find((c) => c.id !== id && c.nome.toLocaleLowerCase("pt-BR") === nome);
    if (igual) throw new ErroDeUso(400, igual.arquivada ? "Já existe uma conta ou cartão arquivado com esse nome" : "Já existe uma conta ou cartão com esse nome");
  }

  function validarConta(corpo: unknown, id?: string): DadosConta {
    const r = esquemaConta.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    conferirNome(r.data.nome, id);
    return r.data;
  }

  function validarCartao(corpo: unknown, id?: string): DadosCartao {
    const r = esquemaCartao.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    conferirNome(r.data.nome, id);
    return r.data;
  }

  function cartaoOu404(id: string): LinhaConta {
    const conta = buscarConta(id);
    if (conta?.tipo !== "cartao") throw new ErroDeUso(404, "Cartão não encontrado");
    return conta;
  }

  function montarFatura(cartao: LinhaConta, mes: string, total: number, pago: number): Fatura {
    const datas = datasDaFatura(mes, cartao);
    const aberta = faturaDaCompra(hoje(), cartao.fechamento);
    const status = mes > aberta ? "futura" : mes === aberta ? "aberta" : total > pago ? "fechada" : "paga";
    return { mes, ...datas, status, total, pago };
  }

  function listarFaturas(cartao: LinhaConta): Fatura[] {
    const linhas = db.prepare(`
      SELECT fatura AS mes, SUM(CASE WHEN tipo = 'saida' THEN valor ELSE 0 END) AS total,
             SUM(CASE WHEN tipo = 'transferencia' THEN valor ELSE 0 END) AS pago
      FROM lancamentos WHERE excluido_em IS NULL AND fatura IS NOT NULL AND (conta_id = ? OR conta_destino_id = ?)
      GROUP BY fatura ORDER BY fatura`).all(cartao.id, cartao.id) as { mes: string; total: number; pago: number }[];
    const aberta = faturaDaCompra(hoje(), cartao.fechamento);
    if (!linhas.some((l) => l.mes === aberta)) linhas.push({ mes: aberta, total: 0, pago: 0 });
    return linhas.sort((a, b) => a.mes.localeCompare(b.mes)).map((l) => montarFatura(cartao, l.mes, l.total, l.pago));
  }

  function listarCartoes(): Cartao[] {
    // Compras futuras também ocupam o limite
    return listarContas("9999-12-31").filter((c) => c.tipo === "cartao").map((c) => ({
      id: c.id, nome: c.nome, limite: c.limite, fechamento: c.fechamento, vencimento: c.vencimento, arquivada: c.arquivada,
      disponivel: c.limite + c.saldo, faturas: listarFaturas(c),
    }));
  }
  const buscarCartao = (id: string) => listarCartoes().find((c) => c.id === id);

  function contaOu404(id: string): LinhaConta {
    const conta = buscarConta(id);
    if (!conta) throw new ErroDeUso(404, "Conta não encontrada");
    return conta;
  }

  const repeticoes = recorrentes(app, {
    db, hoje, validar,
    lancar(d, recorrenciaId, prevista) {
      const id = randomUUID();
      const agora = new Date().toISOString();
      db.prepare(`INSERT INTO lancamentos (id, tipo, valor, descricao, categoria_id, conta_id, conta_destino_id, data, fatura,
                                           recorrencia_id, prevista, criado_em, atualizado_em)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, d.tipo, d.valor, d.descricao, ...vinculos(d), d.data, faturaDe(d), recorrenciaId, prevista, agora, agora);
      return buscar(id)!;
    },
  });

  const totais = (mes: string) =>
    db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor END), 0) AS entradas,
             COALESCE(SUM(CASE WHEN tipo = 'saida' THEN valor END), 0) AS saidas
      FROM lancamentos WHERE excluido_em IS NULL AND data >= ? AND data < ?`)
      .get(`${mes}-01`, `${somarMeses(mes, 1)}-01`) as { entradas: number; saidas: number };

  app.get("/api/saude", (_req, res) => { res.json({ ok: true }); });

  rotasDeCategorias(app, db, repeticoes.usaCategoria);

  // Só o dinheiro das contas: a dívida do cartão sai do saldo quando a fatura é paga
  const saldoEm = (ate: string) => listarContas(ate).reduce((s, c) => s + (c.tipo === "conta" ? c.saldo : 0), 0);
  rotaDeGraficos(app, { db, hoje, totais, saldoEm });

  app.get("/api/contas", (_req, res) => {
    res.json(listarContas(hoje()).filter((c) => c.tipo === "conta")
      .map(({ id, nome, saldoInicial, saldo, arquivada }): Conta => ({ id, nome, saldoInicial, saldo, arquivada })));
  });

  app.post("/api/contas", (req, res) => {
    const d = validarConta(req.body);
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare("INSERT INTO contas (id, nome, saldo_inicial, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?)")
      .run(id, d.nome, d.saldoInicial, agora, agora);
    res.status(201).json(buscarConta(id));
  });

  app.put("/api/contas/:id", (req: Request<{ id: string }>, res) => {
    const { id, tipo } = contaOu404(req.params.id);
    if (tipo !== "conta") throw new ErroDeUso(404, "Conta não encontrada");
    const d = validarConta(req.body, id);
    db.prepare("UPDATE contas SET nome = ?, saldo_inicial = ?, atualizado_em = ? WHERE id = ?")
      .run(d.nome, d.saldoInicial, new Date().toISOString(), id);
    res.json(buscarConta(id));
  });

  app.get("/api/cartoes", (_req, res) => { res.json(listarCartoes()); });

  app.post("/api/cartoes", (req, res) => {
    const d = validarCartao(req.body);
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare(`INSERT INTO contas (id, nome, tipo, limite, fechamento, vencimento, criado_em, atualizado_em)
                VALUES (?, ?, 'cartao', ?, ?, ?, ?, ?)`).run(id, d.nome, d.limite, d.fechamento, d.vencimento, agora, agora);
    res.status(201).json(buscarCartao(id));
  });

  app.put("/api/cartoes/:id", (req: Request<{ id: string }>, res) => {
    const antes = cartaoOu404(req.params.id);
    const d = validarCartao(req.body, antes.id);
    const agora = new Date().toISOString();
    db.transaction(() => {
      db.prepare("UPDATE contas SET nome = ?, limite = ?, fechamento = ?, vencimento = ?, atualizado_em = ? WHERE id = ?")
        .run(d.nome, d.limite, d.fechamento, d.vencimento, agora, antes.id);
      if (d.fechamento === antes.fechamento) return;
      // Mudou o fechamento: fatura já fechada fica como está; o que estava em aberto é redistribuído.
      // Parcelas partem da data da compra (a da primeira) para continuarem uma por mês.
      const abertos = db.prepare(`
        SELECT l.id, COALESCE(p.data, l.data) AS data, COALESCE(l.parcela, 1) AS parcela
        FROM lancamentos l LEFT JOIN lancamentos p ON p.compra_id = l.compra_id AND p.parcela = 1
        WHERE (l.conta_id = ? OR l.conta_destino_id = ?) AND l.fatura >= ?`)
        .all(antes.id, antes.id, faturaDaCompra(hoje(), antes.fechamento)) as { id: string; data: string; parcela: number }[];
      const mover = db.prepare("UPDATE lancamentos SET fatura = ?, atualizado_em = ? WHERE id = ?");
      for (const l of abertos) mover.run(somarMeses(faturaDaCompra(l.data, d.fechamento), l.parcela - 1), agora, l.id);
    })();
    res.json(buscarCartao(antes.id));
  });

  app.get("/api/cartoes/:id/faturas/:mes", (req: Request<{ id: string; mes: string }>, res) => {
    const cartao = cartaoOu404(req.params.id);
    const { mes } = req.params;
    if (!mesValido(mes)) throw new ErroDeUso(400, "Mês inválido");
    const itens = db.prepare(`
      SELECT ${CAMPOS} FROM lancamentos
      WHERE excluido_em IS NULL AND fatura = ? AND (conta_id = ? OR conta_destino_id = ?)
      ORDER BY data DESC, criado_em DESC, rowid DESC`).all(mes, cartao.id, cartao.id) as Lancamento[];
    const compras = itens.filter((l) => l.tipo === "saida");
    const pagamentos = itens.filter((l) => l.tipo === "transferencia");
    const somar = (ls: Lancamento[]) => ls.reduce((s, l) => s + l.valor, 0);
    res.json({ ...montarFatura(cartao, mes, somar(compras), somar(pagamentos)), compras, pagamentos } satisfies FaturaDetalhada);
  });

  // Pagar a fatura é uma transferência da conta para o cartão: não conta como um novo gasto.
  app.post("/api/cartoes/:id/faturas/:mes/pagamentos", (req: Request<{ id: string; mes: string }>, res) => {
    const cartao = cartaoOu404(req.params.id);
    const { mes } = req.params;
    const r = esquemaPagamento.safeParse(req.body ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    const d = r.data;
    const conta = buscarConta(d.contaId);
    if (conta?.tipo !== "conta") throw new ErroDeUso(400, "Escolha a conta que vai pagar");
    if (conta.arquivada) throw new ErroDeUso(400, `A conta ${conta.nome} está arquivada`);
    if (d.data > hoje()) throw new ErroDeUso(400, "A data do pagamento não pode ser no futuro");
    const falta = restante(listarFaturas(cartao).find((f) => f.mes === mes) ?? { total: 0, pago: 0 });
    if (falta === 0) throw new ErroDeUso(400, "Esta fatura não tem nada a pagar");
    if (d.valor > falta) throw new ErroDeUso(400, "O valor é maior do que falta pagar");
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare(`INSERT INTO lancamentos (id, tipo, valor, conta_id, conta_destino_id, data, fatura, criado_em, atualizado_em)
                VALUES (?, 'transferencia', ?, ?, ?, ?, ?, ?, ?)`).run(id, d.valor, conta.id, cartao.id, d.data, mes, agora, agora);
    res.status(201).json(buscar(id));
  });

  rotasDeImportacao(app, {
    db, validar, vinculos,
    conferirConta(id) {
      if (contaOu404(id).tipo !== "conta") throw new ErroDeUso(400, "Escolha uma conta, não um cartão");
    },
  });

  // Arquivar e reativar valem para contas e cartões
  app.post("/api/contas/:id/arquivar", (req: Request<{ id: string }>, res) => {
    const { id, tipo } = contaOu404(req.params.id);
    // Com lançamentos futuros incluídos: arquivar não pode esconder dinheiro.
    const contas = listarContas("9999-12-31");
    if (tipo === "conta" && !contas.some((c) => c.id !== id && c.tipo === "conta" && !c.arquivada)) throw new ErroDeUso(400, "Mantenha pelo menos uma conta ativa");
    if (contas.find((c) => c.id === id)!.saldo !== 0)
      throw tipo === "cartao" ? new ErroDeUso(400, "Quite todas as faturas antes de arquivar o cartão")
        : new ErroDeUso(400, "Zere o saldo antes de arquivar, contando os lançamentos futuros. Você pode transferir para outra conta.");
    if (repeticoes.usaConta(id)) throw new ErroDeUso(400, "Há lançamentos recorrentes aqui. Encerre ou troque a conta deles antes de arquivar.");
    const agora = new Date().toISOString();
    db.prepare("UPDATE contas SET arquivado_em = ?, atualizado_em = ? WHERE id = ?").run(agora, agora, id);
    res.json(buscarConta(id));
  });

  app.post("/api/contas/:id/reativar", (req: Request<{ id: string }>, res) => {
    const { id } = contaOu404(req.params.id);
    db.prepare("UPDATE contas SET arquivado_em = NULL, atualizado_em = ? WHERE id = ?").run(new Date().toISOString(), id);
    res.json(buscarConta(id));
  });

  app.get("/api/meses/:mes", (req: Request<{ mes: string }>, res) => {
    const { mes } = req.params;
    if (!mesValido(mes)) throw new ErroDeUso(400, "Mês inválido");
    const saldo = saldoEm(hoje());
    const lancamentos = db.prepare(`
      SELECT ${CAMPOS} FROM lancamentos
      WHERE excluido_em IS NULL AND data >= ? AND data < ?
      ORDER BY data DESC, criado_em DESC, rowid DESC`)
      .all(`${mes}-01`, `${somarMeses(mes, 1)}-01`) as Lancamento[];
    res.json({ mes, ...totais(mes), anterior: totais(somarMeses(mes, -1)), saldo, lancamentos, previstos: repeticoes.previstos(mes) } satisfies Mes);
  });

  // O aparelho escolhe o `id`: se a resposta se perder e ele enviar de novo, o lançamento não se repete.
  app.post("/api/lancamentos", (req, res) => {
    const pedido = z.uuid().default(() => randomUUID()).safeParse(req.body?.id);
    if (!pedido.success) throw new ErroDeUso(400, "Identificador inválido");
    const id = pedido.data;
    const daCompra = "id = ? OR compra_id = (SELECT compra_id FROM lancamentos WHERE id = ?)";
    const { feito, mexido } = db.prepare(`SELECT COUNT(*) AS feito, MAX(atualizado_em > criado_em) AS mexido FROM lancamentos WHERE ${daCompra}`)
      .get(id, id) as { feito: number; mexido: number | null };
    // `corrigido`: a pessoa mudou o lançamento antes de saber que ele já tinha chegado. Só vale se ninguém mexeu nele aqui depois.
    if (feito && (mexido || req.body.corrigido !== true)) return void res.json(buscar(id) ?? { id });
    const d = validar(req.body);
    const p = esquemaParcelas.safeParse(req.body?.parcelas);
    if (!p.success) throw new ErroDeUso(400, p.error.issues[0]?.message ?? "Número de parcelas inválido");
    const parcelas = p.data;
    const fatura = faturaDe(d);
    if (parcelas > 1 && !fatura) throw new ErroDeUso(400, "Só dá para parcelar compras no cartão");
    if (d.valor < parcelas) throw new ErroDeUso(400, "O valor é baixo demais para tantas parcelas");

    const compraId = parcelas > 1 ? randomUUID() : null;
    const agora = new Date().toISOString();
    const inserir = db.prepare(`
      INSERT INTO lancamentos (id, tipo, valor, descricao, categoria_id, conta_id, conta_destino_id, data, fatura,
                               compra_id, parcela, parcelas, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const ids = dividirParcelas(d.valor, parcelas).map((_, i) => i ? randomUUID() : id);
    db.transaction(() => {
      if (feito) db.prepare(`DELETE FROM lancamentos WHERE ${daCompra}`).run(id, id);
      dividirParcelas(d.valor, parcelas).forEach((valor, i) =>
        inserir.run(ids[i], d.tipo, valor, d.descricao, ...vinculos(d), dataDaParcela(d.data, i), fatura && somarMeses(fatura, i),
          compraId, compraId && i + 1, compraId && parcelas, agora, agora));
    })();
    res.status(201).json(buscar(ids[0]!));
  });

  app.put("/api/lancamentos/:id", (req: Request<{ id: string }>, res) => {
    const { id } = req.params;
    const antes = buscar(id);
    if (!antes) throw new ErroDeUso(404, "Lançamento não encontrado");
    if (antes.tipo === "transferencia" && antes.fatura) throw new ErroDeUso(400, "Para corrigir um pagamento, exclua e registre de novo na fatura");
    const d = validar(req.body, antes);
    const agora = new Date().toISOString();
    if (antes.compraId) {
      if (d.tipo !== "saida" || d.contaId !== antes.contaId || d.data !== antes.data)
        throw new ErroDeUso(400, "Para mudar a data ou o cartão de uma compra parcelada, exclua as parcelas e lance de novo");
      const { filtro, valores } = alcance(antes, req.query.escopo);
      db.prepare(`UPDATE lancamentos SET valor = ?, descricao = ?, categoria_id = ?, atualizado_em = ? WHERE excluido_em IS NULL AND ${filtro}`)
        .run(d.valor, d.descricao, d.categoriaId, agora, ...valores);
      return void res.json(buscar(id));
    }
    db.prepare(`UPDATE lancamentos SET tipo = ?, valor = ?, descricao = ?, categoria_id = ?, conta_id = ?, conta_destino_id = ?, data = ?, fatura = ?, atualizado_em = ?
                WHERE id = ?`)
      .run(d.tipo, d.valor, d.descricao, ...vinculos(d), d.data, faturaDe(d, antes), agora, id);
    res.json(buscar(id));
  });

  app.delete("/api/lancamentos/:id", (req: Request<{ id: string }>, res) => {
    const antes = buscar(req.params.id);
    if (!antes) throw new ErroDeUso(404, "Lançamento não encontrado");
    const agora = new Date().toISOString();
    const { filtro, valores } = alcance(antes, req.query.escopo);
    db.prepare(`UPDATE lancamentos SET excluido_em = ?, atualizado_em = ? WHERE excluido_em IS NULL AND ${filtro}`)
      .run(agora, agora, ...valores);
    res.status(204).end();
  });

  app.post("/api/lancamentos/:id/restaurar", (req: Request<{ id: string }>, res) => {
    const refeito = db.prepare(`
      SELECT 1 FROM lancamentos a JOIN lancamentos b ON b.recorrencia_id = a.recorrencia_id AND b.prevista = a.prevista
      WHERE a.id = ? AND b.id <> a.id AND b.excluido_em IS NULL`).get(req.params.id);
    if (refeito) throw new ErroDeUso(400, "Este previsto já foi confirmado de novo");
    // Parcelas excluídas juntas (mesmo horário) voltam juntas
    const r = db.prepare(`
      UPDATE lancamentos SET excluido_em = NULL, atualizado_em = ?
      WHERE excluido_em IS NOT NULL AND (id = ? OR (compra_id, excluido_em) = (SELECT compra_id, excluido_em FROM lancamentos WHERE id = ?))`)
      .run(new Date().toISOString(), req.params.id, req.params.id);
    if (!r.changes) throw new ErroDeUso(404, "Lançamento não encontrado");
    res.json(buscar(req.params.id));
  });

  app.get("/api/lancamentos.csv", (req, res) => {
    const de = String(req.query.de ?? ""), ate = String(req.query.ate ?? "");
    if (!dataValida(de) || !dataValida(ate) || de > ate) throw new ErroDeUso(400, "Período inválido");
    const itens = db.prepare(`
      SELECT l.data, l.tipo, l.descricao, g.nome AS categoria, c.nome AS conta, d.nome AS destino, l.valor, l.parcela, l.parcelas,
             l.fatura, COALESCE(d.fechamento, c.fechamento) AS fechamento, COALESCE(d.vencimento, c.vencimento) AS vencimento
      FROM lancamentos l JOIN contas c ON c.id = l.conta_id
      LEFT JOIN contas d ON d.id = l.conta_destino_id LEFT JOIN categorias g ON g.id = l.categoria_id
      WHERE l.excluido_em IS NULL AND l.data BETWEEN ? AND ? ORDER BY l.data, l.criado_em, l.rowid`).all(de, ate) as {
        data: string; tipo: string; descricao: string; categoria: string | null; conta: string; destino: string | null; valor: number;
        parcela: number | null; parcelas: number | null; fatura: string | null; fechamento: number; vencimento: number;
      }[];
    const br = (data: string) => data.split("-").reverse().join("/");
    const tipos: Record<string, string> = { entrada: "Entrada", saida: "Saída", transferencia: "Transferência" };
    const csv = montarCsv([
      ["Data", "Tipo", "Descrição", "Categoria", "Conta", "Conta de destino", "Valor", "Parcela", "Vencimento da fatura"],
      ...itens.map((l) => [
        br(l.data), l.fatura && l.destino ? "Pagamento de fatura" : tipos[l.tipo]!, l.descricao, l.categoria ?? "", l.conta, l.destino ?? "",
        centavosParaCampo(l.valor), l.parcela ? `${l.parcela} de ${l.parcelas}` : "", l.fatura ? br(datasDaFatura(l.fatura, l).vence) : "",
      ]),
    ]);
    res.attachment(`simplefi-${de}-a-${ate}.csv`).type("text/csv; charset=utf-8").send(csv);
  });

  if (backups) {
    app.get("/api/backups", (_req, res) => { res.json(backups.listar()); });
    app.post("/api/backups", (_req, res) => { res.status(201).json(backups.fazer("manual")); });
    app.post("/api/backups/:arquivo/restaurar", (req: Request<{ arquivo: string }>, res) => {
      backups.restaurar(req.params.arquivo);
      res.status(204).end();
    });
  }

  app.use("/api", (_req, res) => { res.status(404).json({ erro: "Rota não encontrada" }); });

  if (pastaTela && existsSync(join(pastaTela, "index.html"))) {
    app.use(express.static(pastaTela));
    app.use("/assets", (_req, res) => { res.status(404).end(); }); // arquivo de versão antiga
    app.get("/{*rota}", (_req: Request, res: Response) => { res.sendFile("index.html", { root: pastaTela }); });
  }

  const tratarErro: ErrorRequestHandler = (erro, _req, res, _next) => {
    if (erro instanceof ErroDeUso) return void res.status(erro.status).json({ erro: erro.message });
    if (erro?.type === "entity.parse.failed") return void res.status(400).json({ erro: "Dados inválidos" });
    console.error(erro);
    res.status(500).json({ erro: "Algo deu errado no servidor" });
  };
  app.use(tratarErro);
  return app;
}
