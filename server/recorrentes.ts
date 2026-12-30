import { randomUUID } from "node:crypto";
import type { Express, Request } from "express";
import type { Banco } from "./banco.ts";
import { ErroDeUso } from "./erros.ts";
import { ocorrencias } from "../shared/recorrencia.ts";
import { esquemaRepeticao } from "../shared/tipos.ts";
import type { DadosLancamento, Lancamento, Previsto, Recorrencia, Repeticao } from "../shared/tipos.ts";

interface Dependencias {
  db: Banco;
  hoje: () => string;
  validar: (corpo: unknown) => DadosLancamento;
  /** Grava um lançamento de verdade, ligado à repetição e à data prevista. */
  lancar: (d: DadosLancamento, recorrenciaId: string, prevista: string) => Lancamento;
}
type Linha = DadosLancamento & Repeticao & { id: string; pausadaDesde: string | null };
type Req = Request<{ id: string }>;

const CAMPOS = `id, tipo, valor, descricao, categoria_id AS categoriaId, conta_id AS contaId, conta_destino_id AS contaDestinoId,
  inicio AS data, frequencia, fim, pausada_desde AS pausadaDesde`;

// Uma ocorrência prevista não é gravada: ela é calculada, e some quando existe um lançamento
// ou um pulo com aquela data. Por isso abrir o app várias vezes nunca duplica nada.
export function recorrentes(app: Express, { db, hoje, validar, lancar }: Dependencias) {
  const listar = () => db.prepare(`SELECT ${CAMPOS} FROM recorrencias WHERE excluido_em IS NULL ORDER BY criado_em, rowid`).all() as Linha[];

  function buscar(id: string): Linha {
    const r = listar().find((x) => x.id === id);
    if (!r) throw new ErroDeUso(404, "Repetição não encontrada");
    return r;
  }

  const resolvidas = (id: string) => new Set(db.prepare(`
    SELECT prevista FROM lancamentos WHERE recorrencia_id = ? AND excluido_em IS NULL
    UNION SELECT data FROM recorrencias_puladas WHERE recorrencia_id = ?`).pluck().all(id, id) as string[]);

  const datas = (r: Linha, de?: string) => ocorrencias({ inicio: r.data, frequencia: r.frequencia, fim: r.fim }, de);

  /** Datas ainda não confirmadas nem puladas, de `de` até `ate`. */
  function pendentes(r: Linha, de: string | undefined, ate: string): string[] {
    const prontas = resolvidas(r.id);
    const lista: string[] = [];
    for (const d of datas(r, de)) {
      if (d > ate) break;
      if (!prontas.has(d)) lista.push(d);
    }
    return lista;
  }

  function detalhar(r: Linha): Recorrencia {
    const { pausadaDesde, ...resto } = r;
    const prontas = resolvidas(r.id);
    let proxima: string | null = null;
    for (const d of datas(r, pausadaDesde ? hoje() : undefined)) if (!prontas.has(d)) { proxima = d; break; }
    return { ...resto, pausada: pausadaDesde !== null, proxima };
  }

  /** Do mês pedido; no mês atual, junta também os atrasados. */
  function previstos(mes: string): Previsto[] {
    const de = mes === hoje().slice(0, 7) ? undefined : `${mes}-01`;
    return listar().filter((r) => !r.pausadaDesde).flatMap((r) => {
      const { id, frequencia: _f, fim: _i, pausadaDesde: _p, ...dados } = r;
      return pendentes(r, de, `${mes}-31`).map((data) => ({ ...dados, data, recorrenciaId: id }));
    }).sort((a, b) => a.data.localeCompare(b.data));
  }

  function validarRepeticao(corpo: unknown, d: DadosLancamento): Repeticao {
    const r = esquemaRepeticao.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    if (r.data.fim && r.data.fim < d.data) throw new ErroDeUso(400, "A data final precisa ser depois do início");
    return r.data;
  }

  function conferirInicio(data: string) {
    if (data < `${hoje().slice(0, 7)}-01`) throw new ErroDeUso(400, "A repetição precisa começar neste mês ou depois");
  }

  function conferirPrevista(r: Linha, prevista: unknown): string {
    if (typeof prevista === "string" && /^\d{4}-\d{2}-\d{2}$/.test(prevista) && !r.pausadaDesde && prevista >= r.data
      && pendentes(r, prevista, prevista).length) return prevista;
    throw new ErroDeUso(400, "Este previsto já foi resolvido ou mudou. Atualize a tela.");
  }

  const valores = (d: DadosLancamento, r: Repeticao) => [
    d.tipo, d.valor, d.descricao, d.tipo === "transferencia" ? null : d.categoriaId, d.contaId,
    d.tipo === "transferencia" ? d.contaDestinoId : null, d.data, r.frequencia, r.fim,
  ];

  app.get("/api/recorrentes", (_req, res) => { res.json(listar().map(detalhar)); });

  app.post("/api/recorrentes", (req, res) => {
    const d = validar(req.body);
    const r = validarRepeticao(req.body, d);
    conferirInicio(d.data);
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.transaction(() => {
      db.prepare(`INSERT INTO recorrencias (tipo, valor, descricao, categoria_id, conta_id, conta_destino_id, inicio, frequencia, fim, id, criado_em, atualizado_em)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...valores(d, r), id, agora, agora);
      if (d.data <= hoje()) lancar(d, id, d.data); // o que já aconteceu entra direto
    })();
    res.status(201).json(detalhar(buscar(id)));
  });

  app.put("/api/recorrentes/:id", (req: Req, res) => {
    const antes = buscar(req.params.id);
    const d = validar(req.body);
    const r = validarRepeticao(req.body, d);
    if (d.data !== antes.data) conferirInicio(d.data);
    if (d.data !== antes.data || r.frequencia !== antes.frequencia) {
      // Com outras datas, o que já foi resolvido não seria reconhecido e voltaria como previsto
      const ultima = [...resolvidas(antes.id)].sort().at(-1);
      if (ultima && d.data <= ultima)
        throw new ErroDeUso(400, `Escolha uma data depois de ${ultima.split("-").reverse().join("/")}, a última já resolvida`);
    }
    db.prepare(`UPDATE recorrencias SET tipo = ?, valor = ?, descricao = ?, categoria_id = ?, conta_id = ?, conta_destino_id = ?,
                inicio = ?, frequencia = ?, fim = ?, atualizado_em = ? WHERE id = ?`).run(...valores(d, r), new Date().toISOString(), antes.id);
    res.json(detalhar(buscar(antes.id)));
  });

  app.post("/api/recorrentes/:id/confirmar", (req: Req, res) => {
    const r = buscar(req.params.id);
    const prevista = conferirPrevista(r, req.body?.prevista);
    res.status(201).json(lancar(validar(req.body), r.id, prevista));
  });

  const pular = (id: string, data: string) => db.prepare("INSERT OR IGNORE INTO recorrencias_puladas (recorrencia_id, data, criado_em) VALUES (?, ?, ?)")
    .run(id, data, new Date().toISOString());

  app.post("/api/recorrentes/:id/pular", (req: Req, res) => {
    const r = buscar(req.params.id);
    pular(r.id, conferirPrevista(r, req.body?.prevista));
    res.status(204).end();
  });

  app.post("/api/recorrentes/:id/despular", (req: Req, res) => {
    db.prepare("DELETE FROM recorrencias_puladas WHERE recorrencia_id = ? AND data = ?").run(buscar(req.params.id).id, String(req.body?.prevista));
    res.status(204).end();
  });

  const mudar = (coluna: "pausada_desde" | "excluido_em", valor: string | null, id: string) =>
    db.prepare(`UPDATE recorrencias SET ${coluna} = ?, atualizado_em = ? WHERE id = ?`).run(valor, new Date().toISOString(), id);

  app.post("/api/recorrentes/:id/pausar", (req: Req, res) => {
    const r = buscar(req.params.id);
    if (!r.pausadaDesde) mudar("pausada_desde", hoje(), r.id);
    res.status(204).end();
  });

  app.post("/api/recorrentes/:id/retomar", (req: Req, res) => {
    const r = buscar(req.params.id);
    db.transaction(() => {
      // O que caiu durante a pausa não volta como atrasado
      if (r.pausadaDesde) for (const d of pendentes(r, r.pausadaDesde, hoje())) if (d < hoje()) pular(r.id, d);
      mudar("pausada_desde", null, r.id);
    })();
    res.status(204).end();
  });

  app.delete("/api/recorrentes/:id", (req: Req, res) => {
    mudar("excluido_em", new Date().toISOString(), buscar(req.params.id).id);
    res.status(204).end();
  });

  app.post("/api/recorrentes/:id/restaurar", (req: Req, res) => {
    mudar("excluido_em", null, req.params.id);
    res.json(detalhar(buscar(req.params.id)));
  });

  return {
    previstos,
    usaCategoria: (id: string) => listar().some((r) => r.tipo !== "transferencia" && r.categoriaId === id),
    usaConta: (id: string) => listar().some((r) => r.contaId === id || (r.tipo === "transferencia" && r.contaDestinoId === id)),
  };
}
