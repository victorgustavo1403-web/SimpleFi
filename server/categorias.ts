import { randomUUID } from "node:crypto";
import type { Express, Request } from "express";
import type { Banco } from "./banco.ts";
import { ErroDeUso } from "./erros.ts";
import { esquemaCategoria } from "../shared/tipos.ts";
import type { Categoria, DadosCategoria } from "../shared/tipos.ts";

type Req = Request<{ id: string }>;

export function rotasDeCategorias(app: Express, db: Banco, emRecorrente: (categoriaId: string) => boolean) {
  const listar = () => (db.prepare(`
    SELECT id, nome, tipo, cor, icone, limite, arquivado_em IS NOT NULL AS arquivada FROM categorias
    WHERE excluido_em IS NULL ORDER BY ordem, rowid`).all() as (Omit<Categoria, "arquivada"> & { arquivada: number })[])
    .map((c): Categoria => ({ ...c, arquivada: c.arquivada === 1 }));

  function buscar(id: string): Categoria {
    const c = listar().find((x) => x.id === id);
    if (!c) throw new ErroDeUso(404, "Categoria não encontrada");
    return c;
  }

  function validar(corpo: unknown, antes?: Categoria): DadosCategoria {
    const r = esquemaCategoria.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, r.error.issues[0]?.message ?? "Dados inválidos");
    // Trocar o tipo deixaria lançamentos antigos com a categoria errada
    if (antes && antes.tipo !== r.data.tipo) throw new ErroDeUso(400, "O tipo da categoria não pode mudar");
    const nome = r.data.nome.toLocaleLowerCase("pt-BR");
    const igual = listar().find((c) => c.id !== antes?.id && c.tipo === r.data.tipo && c.nome.toLocaleLowerCase("pt-BR") === nome);
    if (igual) throw new ErroDeUso(400, igual.arquivada ? "Já existe uma categoria arquivada com esse nome" : "Já existe uma categoria com esse nome");
    return { ...r.data, limite: r.data.tipo === "saida" ? r.data.limite : null };
  }

  const arquivar = (valor: string | null, id: string) =>
    db.prepare("UPDATE categorias SET arquivado_em = ?, atualizado_em = ? WHERE id = ?").run(valor, new Date().toISOString(), id);

  app.get("/api/categorias", (_req, res) => { res.json(listar()); });

  app.post("/api/categorias", (req, res) => {
    const d = validar(req.body);
    const id = randomUUID();
    const agora = new Date().toISOString();
    db.prepare(`INSERT INTO categorias (id, nome, tipo, cor, icone, limite, ordem, criado_em, atualizado_em)
                VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(ordem), 0) + 1 FROM categorias), ?, ?)`)
      .run(id, d.nome, d.tipo, d.cor, d.icone, d.limite, agora, agora);
    res.status(201).json(buscar(id));
  });

  app.put("/api/categorias/:id", (req: Req, res) => {
    const antes = buscar(req.params.id);
    const d = validar(req.body, antes);
    db.prepare("UPDATE categorias SET nome = ?, cor = ?, icone = ?, limite = ?, atualizado_em = ? WHERE id = ?")
      .run(d.nome, d.cor, d.icone, d.limite, new Date().toISOString(), antes.id);
    res.json(buscar(antes.id));
  });

  app.post("/api/categorias/:id/mover", (req: Req, res) => {
    const c = buscar(req.params.id);
    const passo = req.body?.passo;
    if (passo !== 1 && passo !== -1) throw new ErroDeUso(400, "Escolha subir ou descer");
    const ids = listar().filter((x) => x.tipo === c.tipo && !x.arquivada).map((x) => x.id);
    const de = ids.indexOf(c.id);
    const para = de + passo;
    if (de >= 0 && para >= 0 && para < ids.length) {
      ids.splice(para, 0, ...ids.splice(de, 1));
      const gravar = db.prepare("UPDATE categorias SET ordem = ? WHERE id = ?");
      db.transaction(() => ids.forEach((id, i) => gravar.run(i, id)))();
    }
    res.json(listar());
  });

  app.post("/api/categorias/:id/arquivar", (req: Req, res) => {
    const c = buscar(req.params.id);
    if (!listar().some((x) => x.id !== c.id && x.tipo === c.tipo && !x.arquivada)) throw new ErroDeUso(400, "Mantenha pelo menos uma categoria deste tipo");
    if (emRecorrente(c.id)) throw new ErroDeUso(400, "Há lançamentos recorrentes nesta categoria. Encerre ou troque a categoria deles antes de arquivar.");
    arquivar(new Date().toISOString(), c.id);
    res.json(buscar(c.id));
  });

  app.post("/api/categorias/:id/reativar", (req: Req, res) => {
    arquivar(null, buscar(req.params.id).id);
    res.json(buscar(req.params.id));
  });
}
