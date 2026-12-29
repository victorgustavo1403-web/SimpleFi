import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import type { ErrorRequestHandler, Request, Response } from "express";
import type { Banco } from "./banco.ts";
import { esquemaLancamento } from "../shared/tipos.ts";
import type { Categoria, Conta, DadosLancamento, Lancamento, Mes } from "../shared/tipos.ts";
import { dataLocal, mesValido, somarMeses } from "../shared/datas.ts";

class ErroDeUso extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

const CAMPOS = "id, tipo, valor, descricao, categoria_id AS categoriaId, conta_id AS contaId, data";

interface Opcoes { pastaTela?: string; hoje?: () => string }

export function criarApp(db: Banco, { pastaTela, hoje = dataLocal }: Opcoes = {}) {
  const app = express();
  app.disable("x-powered-by");

  // Só atende pelo próprio computador ou pela rede privada do Tailscale.
  // Impede que um site malicioso aponte o domínio dele para este servidor.
  app.use((req, res, next) => {
    const host = req.hostname ?? "";
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".ts.net")) return next();
    res.status(403).json({ erro: "Endereço não permitido" });
  });
  app.use(express.json({ limit: "50kb" }));
  app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  const buscar = (id: string) =>
    db.prepare(`SELECT ${CAMPOS} FROM lancamentos WHERE id = ? AND excluido_em IS NULL`).get(id) as Lancamento | undefined;

  function validar(corpo: unknown): DadosLancamento {
    const r = esquemaLancamento.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    const categoria = db.prepare("SELECT tipo FROM categorias WHERE id = ? AND excluido_em IS NULL")
      .get(r.data.categoriaId) as { tipo: string } | undefined;
    if (!categoria) throw new ErroDeUso(400, "Categoria não encontrada");
    if (categoria.tipo !== r.data.tipo) throw new ErroDeUso(400, "A categoria não combina com o tipo do lançamento");
    if (!db.prepare("SELECT 1 FROM contas WHERE id = ? AND excluido_em IS NULL").get(r.data.contaId))
      throw new ErroDeUso(400, "Conta não encontrada");
    return r.data;
  }

  const totais = (mes: string) =>
    db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor END), 0) AS entradas,
             COALESCE(SUM(CASE WHEN tipo = 'saida' THEN valor END), 0) AS saidas
      FROM lancamentos WHERE excluido_em IS NULL AND data >= ? AND data < ?`)
      .get(`${mes}-01`, `${somarMeses(mes, 1)}-01`) as { entradas: number; saidas: number };

  app.get("/api/saude", (_req, res) => { res.json({ ok: true }); });

  app.get("/api/categorias", (_req, res) => {
    res.json(db.prepare("SELECT id, nome, tipo, cor FROM categorias WHERE excluido_em IS NULL ORDER BY ordem").all() as Categoria[]);
  });

  app.get("/api/contas", (_req, res) => {
    res.json(db.prepare("SELECT id, nome FROM contas WHERE excluido_em IS NULL ORDER BY criado_em").all() as Conta[]);
  });

  app.get("/api/meses/:mes", (req: Request<{ mes: string }>, res) => {
    const { mes } = req.params;
    if (!mesValido(mes)) throw new ErroDeUso(400, "Mês inválido");
    const { saldo } = db.prepare(`
      SELECT (SELECT COALESCE(SUM(saldo_inicial), 0) FROM contas WHERE excluido_em IS NULL)
           + (SELECT COALESCE(SUM(CASE tipo WHEN 'entrada' THEN valor WHEN 'saida' THEN -valor ELSE 0 END), 0)
              FROM lancamentos WHERE excluido_em IS NULL AND data <= ?) AS saldo`)
      .get(hoje()) as { saldo: number };
    const lancamentos = db.prepare(`
      SELECT ${CAMPOS} FROM lancamentos
      WHERE excluido_em IS NULL AND tipo <> 'transferencia' AND data >= ? AND data < ?
      ORDER BY data DESC, criado_em DESC, rowid DESC`)
      .all(`${mes}-01`, `${somarMeses(mes, 1)}-01`) as Lancamento[];
    res.json({ mes, ...totais(mes), anterior: totais(somarMeses(mes, -1)), saldo, lancamentos } satisfies Mes);
  });

  app.post("/api/lancamentos", (req, res) => {
    const d = validar(req.body);
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare(`INSERT INTO lancamentos (id, tipo, valor, descricao, categoria_id, conta_id, data, criado_em, atualizado_em)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, d.tipo, d.valor, d.descricao, d.categoriaId, d.contaId, d.data, agora, agora);
    res.status(201).json(buscar(id));
  });

  app.put("/api/lancamentos/:id", (req: Request<{ id: string }>, res) => {
    const { id } = req.params;
    if (!buscar(id)) throw new ErroDeUso(404, "Lançamento não encontrado");
    const d = validar(req.body);
    db.prepare(`UPDATE lancamentos SET tipo = ?, valor = ?, descricao = ?, categoria_id = ?, conta_id = ?, data = ?, atualizado_em = ?
                WHERE id = ?`)
      .run(d.tipo, d.valor, d.descricao, d.categoriaId, d.contaId, d.data, new Date().toISOString(), id);
    res.json(buscar(id));
  });

  app.delete("/api/lancamentos/:id", (req: Request<{ id: string }>, res) => {
    const agora = new Date().toISOString();
    const r = db.prepare("UPDATE lancamentos SET excluido_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL")
      .run(agora, agora, req.params.id);
    if (!r.changes) throw new ErroDeUso(404, "Lançamento não encontrado");
    res.status(204).end();
  });

  app.post("/api/lancamentos/:id/restaurar", (req: Request<{ id: string }>, res) => {
    const r = db.prepare("UPDATE lancamentos SET excluido_em = NULL, atualizado_em = ? WHERE id = ? AND excluido_em IS NOT NULL")
      .run(new Date().toISOString(), req.params.id);
    if (!r.changes) throw new ErroDeUso(404, "Lançamento não encontrado");
    res.json(buscar(req.params.id));
  });

  app.use("/api", (_req, res) => { res.status(404).json({ erro: "Rota não encontrada" }); });

  if (pastaTela && existsSync(join(pastaTela, "index.html"))) {
    app.use(express.static(pastaTela));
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
