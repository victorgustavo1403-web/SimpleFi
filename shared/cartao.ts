import { somarMeses } from "./datas.ts";
import type { Fatura } from "./tipos.ts";

// Uma fatura é identificada pelo mês em que fecha ("AAAA-MM").

/** O dia dentro do mês, recuando para o último quando ele não existe (31 em fevereiro vira 28 ou 29). */
export function diaNoMes(mes: string, dia: number): string {
  const [ano = 0, m = 1] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

/** Compra feita no próprio dia do fechamento já entra na fatura seguinte. */
export function faturaDaCompra(data: string, fechamento: number): string {
  const mes = data.slice(0, 7);
  return data < diaNoMes(mes, fechamento) ? mes : somarMeses(mes, 1);
}

/** Vence no mesmo mês se o dia do vencimento vier depois do fechamento; senão, no mês seguinte. */
export function datasDaFatura(mes: string, dias: { fechamento: number; vencimento: number }) {
  return {
    fecha: diaNoMes(mes, dias.fechamento),
    vence: diaNoMes(dias.vencimento > dias.fechamento ? mes : somarMeses(mes, 1), dias.vencimento),
  };
}

export const restante = (f: Pick<Fatura, "total" | "pago">) => Math.max(0, f.total - f.pago);
