import { z } from "zod";
import { dataValida } from "./datas.ts";

// As mesmas regras valem no formulário e no servidor.
export const esquemaLancamento = z.object({
  tipo: z.enum(["entrada", "saida"], "Escolha entrada ou saída"),
  valor: z.int("Informe um valor válido").positive("O valor precisa ser maior que zero").max(99_999_999_999, "Valor alto demais"),
  descricao: z.string().trim().max(120, "Use até 120 caracteres").default(""),
  categoriaId: z.string("Escolha uma categoria").min(1, "Escolha uma categoria"),
  contaId: z.string("Escolha uma conta").min(1, "Escolha uma conta"),
  data: z.string().refine(dataValida, "Data inválida"),
});

export type DadosLancamento = z.infer<typeof esquemaLancamento>;
export type Lancamento = DadosLancamento & { id: string };
export type Tipo = DadosLancamento["tipo"];

export interface Categoria { id: string; nome: string; tipo: Tipo; cor: string }
export interface Conta { id: string; nome: string }

export interface Mes {
  mes: string;
  entradas: number;
  saidas: number;
  anterior: { entradas: number; saidas: number };
  /** Saldo de todas as contas até hoje. Lançamento com data futura ainda não conta. */
  saldo: number;
  lancamentos: Lancamento[];
}
