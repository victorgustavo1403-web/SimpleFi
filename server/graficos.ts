import type { Express } from "express";
import type { Banco } from "./banco.ts";
import { ErroDeUso } from "./erros.ts";
import { mesValido, somarMeses } from "../shared/datas.ts";
import type { Graficos } from "../shared/tipos.ts";

interface Dependencias {
  db: Banco;
  hoje: () => string;
  totais: (mes: string) => { entradas: number; saidas: number };
  /** Soma das contas, sem os cartões, até a data */
  saldoEm: (ate: string) => number;
}

export function rotaDeGraficos(app: Express, { db, hoje, totais, saldoEm }: Dependencias) {
  app.get("/api/graficos", (req, res) => {
    const ate = String(req.query.ate ?? ""), quantos = Number(req.query.meses);
    if (!mesValido(ate) || !Number.isInteger(quantos) || quantos < 1 || quantos > 24) throw new ErroDeUso(400, "Período inválido");
    const meses = Array.from({ length: quantos }, (_, i) => somarMeses(ate, i - quantos + 1));
    const agora = hoje();
    const categorias = db.prepare(`
      SELECT categoria_id AS categoriaId, SUM(valor) AS total FROM lancamentos
      WHERE excluido_em IS NULL AND tipo = 'saida' AND data >= ? AND data < ?
      GROUP BY categoria_id ORDER BY total DESC`).all(`${meses[0]}-01`, `${somarMeses(ate, 1)}-01`) as Graficos["categorias"];
    res.json({
      meses: meses.map((mes) => ({ mes, ...totais(mes), saldo: saldoEm(agora < `${mes}-31` ? agora : `${mes}-31`) })),
      categorias,
    } satisfies Graficos);
  });
}
