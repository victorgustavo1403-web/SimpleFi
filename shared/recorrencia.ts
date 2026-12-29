import { dataDaParcela } from "./parcelas.ts";
import type { Frequencia } from "./tipos.ts";

export const FREQUENCIAS: Record<Frequencia, string> = { semanal: "Toda semana", mensal: "Todo mês", anual: "Todo ano" };

interface Repete { inicio: string; frequencia: Frequencia; fim: string | null }

const DIA = 86_400_000;
const numero = (data: string) => Date.parse(`${data}T00:00:00Z`) / DIA;
const texto = (n: number) => new Date(n * DIA).toISOString().slice(0, 10);

/**
 * As datas de uma repetição, a partir de `de`. Cada uma é contada do início, e não da anterior:
 * assim o dia 31 volta a ser 31 depois de fevereiro.
 */
export function* ocorrencias(r: Repete, de = r.inicio): Generator<string> {
  const passo = { semanal: 7, mensal: 1, anual: 12 }[r.frequencia];
  const data = (i: number) => r.frequencia === "semanal" ? texto(numero(r.inicio) + i * passo) : dataDaParcela(r.inicio, i * passo);
  const [ai = 0, mi = 0] = r.inicio.split("-").map(Number), [ad = 0, md = 0] = de.split("-").map(Number);
  const distancia = r.frequencia === "semanal" ? numero(de) - numero(r.inicio) : (ad - ai) * 12 + md - mi;
  for (let i = Math.max(0, Math.floor(distancia / passo)); ; i++) {
    const d = data(i);
    if ((r.fim && d > r.fim) || d > "9998") return;
    if (d >= de) yield d;
  }
}
