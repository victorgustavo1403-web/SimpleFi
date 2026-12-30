import { randomUUID } from "node:crypto";
import express from "express";
import type { Express, Request } from "express";
import { z } from "zod";
import type { Banco } from "./banco.ts";
import { ErroDeUso } from "./erros.ts";
import { dataValida } from "../shared/datas.ts";
import { MAX_ITENS, semAcento } from "../shared/extrato.ts";
import type { ItemConferido, ResultadoImportacao } from "../shared/tipos.ts";
import type { DadosLancamento } from "../shared/tipos.ts";

const item = z.object({
  data: z.string().refine(dataValida, "Data inválida"),
  valor: z.int().min(-99_999_999_999).max(99_999_999_999).refine((v) => v !== 0, "Valor inválido"),
  descricao: z.string().trim().max(120),
  chave: z.string().min(1).max(500),
});
const pedidoConferir = z.object({ contaId: z.string(), itens: z.array(item).min(1).max(MAX_ITENS) });
const pedidoImportar = z.object({ contaId: z.string(), itens: z.array(item.extend({ destino: z.string() })).min(1).max(MAX_ITENS) });

// Palavras que o banco repete em tudo e não dizem quem recebeu ou pagou
const COMUNS = new Set("pix enviado recebido recebida enviada compra no na de da do das dos em debito credito cartao estabelecimento cp transferencia pagamento para ltda sa".split(" "));
const palavras = (t: string) => new Set(semAcento(t).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !COMUNS.has(p) && !/^\d{3,}$/.test(p)));

interface Dependencias {
  db: Banco;
  validar: (corpo: unknown) => DadosLancamento;
  /** Lança erro se a conta não existir ou for um cartão */
  conferirConta: (id: string) => void;
  vinculos: (d: DadosLancamento) => (string | null)[];
}

/** O corpo da importação é maior que o dos outros pedidos. Precisa vir antes do limite geral. */
export const corpoDaImportacao = express.json({ limit: "2mb" });

export function rotasDeImportacao(app: Express, { db, validar, conferirConta, vinculos }: Dependencias) {
  function ler<T>(esquema: z.ZodType<T>, corpo: unknown): T {
    const r = esquema.safeParse(corpo ?? {});
    if (!r.success) throw new ErroDeUso(400, "O extrato tem dados inválidos");
    return r.data;
  }
  const jaImportadas = (contaId: string) => new Set((db.prepare(`
    SELECT chave_importacao AS chave FROM lancamentos
    WHERE excluido_em IS NULL AND chave_importacao IS NOT NULL AND (conta_id = ? OR conta_destino_id = ?)`)
    .all(contaId, contaId) as { chave: string }[]).map((l) => l.chave));

  /** Sugere o destino usado da última vez em algo parecido, ou a categoria "Outros". */
  function criarSugestao(contaId: string) {
    const historico = (db.prepare(`
      SELECT l.descricao, l.tipo, l.conta_id AS contaId,
             CASE WHEN l.tipo <> 'transferencia' THEN 'c:' || l.categoria_id
                  WHEN l.conta_id = ? THEN 't:' || l.conta_destino_id ELSE 't:' || l.conta_id END AS destino
      FROM lancamentos l
      LEFT JOIN categorias g ON g.id = l.categoria_id
      LEFT JOIN contas a ON a.id = l.conta_id LEFT JOIN contas b ON b.id = l.conta_destino_id
      WHERE l.excluido_em IS NULL AND l.descricao <> '' AND l.fatura IS NULL
        AND ((l.tipo <> 'transferencia' AND g.arquivado_em IS NULL)
          OR (l.tipo = 'transferencia' AND (l.conta_id = ? OR l.conta_destino_id = ?) AND a.arquivado_em IS NULL AND b.arquivado_em IS NULL))
      ORDER BY l.data DESC, l.criado_em DESC LIMIT 3000`).all(contaId, contaId, contaId) as
      { descricao: string; tipo: string; contaId: string; destino: string }[])
      .map((h) => ({ destino: h.destino, entra: h.tipo === "entrada" || (h.tipo === "transferencia" && h.contaId !== contaId), termos: palavras(h.descricao) }));
    const categorias = db.prepare("SELECT id, nome, tipo FROM categorias WHERE excluido_em IS NULL AND arquivado_em IS NULL ORDER BY ordem, rowid")
      .all() as { id: string; nome: string; tipo: string }[];
    const padrao = (tipo: string) => {
      const doTipo = categorias.filter((c) => c.tipo === tipo);
      return `c:${(doTipo.find((c) => /^outr/i.test(c.nome)) ?? doTipo.at(-1))!.id}`;
    };
    return (descricao: string, entra: boolean) => {
      const termos = palavras(descricao);
      let melhor = "", nota = 0;
      for (const h of historico) {
        if (h.entra !== entra || !h.termos.size || !termos.size) continue;
        let comuns = 0;
        for (const p of h.termos) if (termos.has(p)) comuns++;
        const n = comuns / Math.min(h.termos.size, termos.size);
        if (n >= 0.5 && n > nota) { nota = n; melhor = h.destino; }
      }
      return melhor ? { destino: melhor, sugerido: true } : { destino: padrao(entra ? "entrada" : "saida"), sugerido: false };
    };
  }

  app.post("/api/importar/conferir", (req, res) => {
    const { contaId, itens } = ler(pedidoConferir, req.body);
    conferirConta(contaId);
    const importadas = jaImportadas(contaId);
    const sugerir = criarSugestao(contaId);
    const doArquivo = new Set(itens.map((i) => i.chave));
    // Lançado à mão, ou vindo de outro arquivo, com o mesmo dia e valor: pode ser a mesma compra
    const parecidos = new Map<string, number>();
    for (const l of db.prepare(`
      SELECT data, CASE WHEN tipo = 'entrada' OR conta_destino_id = ? THEN valor ELSE -valor END AS valor, chave_importacao AS chave
      FROM lancamentos WHERE excluido_em IS NULL AND (conta_id = ? OR conta_destino_id = ?)`)
      .all(contaId, contaId, contaId) as { data: string; valor: number; chave: string | null }[]) {
      if (l.chave && doArquivo.has(l.chave)) continue;
      const k = `${l.data} ${l.valor}`;
      parecidos.set(k, (parecidos.get(k) ?? 0) + 1);
    }
    res.json(itens.map((i): ItemConferido => {
      const sugestao = sugerir(i.descricao, i.valor > 0);
      if (importadas.has(i.chave)) return { ...i, ...sugestao, situacao: "importado" };
      const k = `${i.data} ${i.valor}`, sobra = parecidos.get(k) ?? 0;
      if (sobra) parecidos.set(k, sobra - 1);
      return { ...i, ...sugestao, situacao: sobra ? "parecido" : "novo" };
    }));
  });

  app.post("/api/importar", (req, res) => {
    const { contaId, itens } = ler(pedidoImportar, req.body);
    conferirConta(contaId);
    const lote = randomUUID(), agora = new Date().toISOString();
    const inserir = db.prepare(`
      INSERT INTO lancamentos (id, tipo, valor, descricao, categoria_id, conta_id, conta_destino_id, data, chave_importacao, lote_importacao, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    let importados = 0;
    db.transaction(() => {
      const importadas = jaImportadas(contaId);
      for (const i of itens) {
        if (importadas.has(i.chave)) continue;
        importadas.add(i.chave);
        const entra = i.valor > 0, alvo = i.destino.slice(2);
        const comum = { valor: Math.abs(i.valor), descricao: i.descricao, data: i.data };
        const d = validar(i.destino.startsWith("t:")
          ? { ...comum, tipo: "transferencia", contaId: entra ? alvo : contaId, contaDestinoId: entra ? contaId : alvo }
          : { ...comum, tipo: entra ? "entrada" : "saida", contaId, categoriaId: alvo });
        inserir.run(randomUUID(), d.tipo, d.valor, d.descricao, ...vinculos(d), d.data, i.chave, lote, agora, agora);
        importados++;
      }
    })();
    res.status(201).json({ lote, importados, repetidos: itens.length - importados } satisfies ResultadoImportacao);
  });

  app.delete("/api/importar/:lote", (req: Request<{ lote: string }>, res) => {
    const agora = new Date().toISOString();
    const r = db.prepare("UPDATE lancamentos SET excluido_em = ?, atualizado_em = ? WHERE excluido_em IS NULL AND lote_importacao = ?")
      .run(agora, agora, req.params.lote);
    if (!r.changes) throw new ErroDeUso(404, "Importação não encontrada");
    res.status(204).end();
  });
}
