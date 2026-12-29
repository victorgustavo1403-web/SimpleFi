import { diaNoMes } from "./cartao.ts";
import { somarMeses } from "./datas.ts";

export const MAX_PARCELAS = 48;

/** Divide em centavos inteiros. A sobra da divisão fica na primeira parcela. */
export function dividirParcelas(total: number, quantidade: number): number[] {
  const base = Math.floor(total / quantidade);
  return Array.from({ length: quantidade }, (_, i) => (i === 0 ? total - base * (quantidade - 1) : base));
}

/** Mesmo dia da compra, meses depois. `indice` 0 é a própria compra. */
export function dataDaParcela(compra: string, indice: number): string {
  return diaNoMes(somarMeses(compra.slice(0, 7), indice), Number(compra.slice(8)));
}
