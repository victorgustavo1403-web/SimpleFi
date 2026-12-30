import { CORES, ICONES } from "./categorias.ts";
import type { Cor, NomeIcone } from "./categorias.ts";
import { z } from "zod";
import { dataValida } from "./datas.ts";
import { MAX_PARCELAS } from "./parcelas.ts";
import type { ItemExtrato } from "./extrato.ts";

// As mesmas regras valem no formulário e no servidor.
const comum = {
  valor: z.int("Informe um valor válido").positive("O valor precisa ser maior que zero").max(99_999_999_999, "Valor alto demais"),
  descricao: z.string().trim().max(120, "Use até 120 caracteres").default(""),
  contaId: z.string("Escolha uma conta").min(1, "Escolha uma conta"),
  data: z.string().refine(dataValida, "Data inválida"),
};

const esquemaMovimento = z.object({
  tipo: z.enum(["entrada", "saida"]),
  categoriaId: z.string("Escolha uma categoria").min(1, "Escolha uma categoria"),
  ...comum,
});

const esquemaTransferencia = z.object({
  tipo: z.literal("transferencia"),
  contaDestinoId: z.string("Escolha a conta de destino").min(1, "Escolha a conta de destino"),
  ...comum,
}).refine((t) => t.contaId !== t.contaDestinoId, "Escolha duas contas diferentes");

export const esquemaLancamento = z.discriminatedUnion("tipo", [esquemaMovimento, esquemaTransferencia],
  "Escolha entrada, saída ou transferência");

export const esquemaParcelas = z.int("Número de parcelas inválido").min(1, "Número de parcelas inválido")
  .max(MAX_PARCELAS, `Use até ${MAX_PARCELAS} parcelas`).default(1);

export const esquemaRepeticao = z.object({
  frequencia: z.enum(["semanal", "mensal", "anual"], "Escolha de quanto em quanto tempo repete"),
  fim: z.string().refine(dataValida, "Data final inválida").nullable().default(null),
});

export const esquemaCategoria = z.object({
  nome: z.string("Dê um nome para a categoria").trim().min(1, "Dê um nome para a categoria").max(30, "Use até 30 caracteres"),
  tipo: z.enum(["entrada", "saida"], "Escolha entrada ou saída"),
  cor: z.enum(Object.keys(CORES) as Cor[], "Escolha uma cor da lista"),
  icone: z.enum(Object.keys(ICONES) as NomeIcone[], "Escolha um ícone da lista"),
  /** Quanto se planeja gastar por mês. Só em categoria de saída. */
  limite: z.int("Informe um limite válido").positive("O limite precisa ser maior que zero").max(99_999_999_999, "Valor alto demais").nullable().default(null),
});

export const esquemaConta = z.object({
  nome: z.string("Dê um nome para a conta").trim().min(1, "Dê um nome para a conta").max(40, "Use até 40 caracteres"),
  /** Pode ser negativo, como em uma conta no cheque especial. */
  saldoInicial: z.int("Informe um saldo válido").min(-99_999_999_999, "Valor alto demais").max(99_999_999_999, "Valor alto demais"),
});

const dia = z.int("Escolha um dia de 1 a 31").min(1, "Escolha um dia de 1 a 31").max(31, "Escolha um dia de 1 a 31");
export const esquemaCartao = z.object({
  nome: z.string("Dê um nome para o cartão").trim().min(1, "Dê um nome para o cartão").max(40, "Use até 40 caracteres"),
  limite: z.int("Informe um limite válido").positive("O limite precisa ser maior que zero").max(99_999_999_999, "Valor alto demais"),
  fechamento: dia,
  vencimento: dia,
});

export const esquemaPagamento = z.object({ valor: comum.valor, contaId: comum.contaId, data: comum.data });

/** Linha do extrato já comparada com o que está no app */
export interface ItemConferido extends ItemExtrato {
  situacao: "novo" | "importado" | "parecido";
  /** "c:" e a categoria, ou "t:" e a outra conta de uma transferência */
  destino: string;
  /** O destino veio do histórico */
  sugerido: boolean;
}
export interface ResultadoImportacao { lote: string; importados: number; repetidos: number }

/** Ao editar ou excluir uma parcela: só ela, ou ela e as próximas */
export type Escopo = "esta" | "proximas";
export type DadosLancamento = z.infer<typeof esquemaLancamento>;
export type Lancamento = DadosLancamento & {
  id: string;
  /** Mês de fechamento da fatura, em compra no cartão ou pagamento de fatura */
  fatura: string | null;
  /** Compra parcelada: o que liga as parcelas, o número desta e o total delas */
  compraId: string | null;
  parcela: number | null;
  parcelas: number | null;
};
export type Tipo = DadosLancamento["tipo"];
export type Repeticao = z.infer<typeof esquemaRepeticao>;
export type Frequencia = Repeticao["frequencia"];
/** `data` é o início da repetição */
export type Recorrencia = DadosLancamento & Repeticao & {
  id: string;
  pausada: boolean;
  /** Próxima data sem confirmar, ou null se a repetição terminou */
  proxima: string | null;
};
/** `data` é a data prevista. Não conta em saldo, totais nem fatura até ser confirmado. */
export type Previsto = DadosLancamento & { recorrenciaId: string };
export type DadosConta = z.infer<typeof esquemaConta>;
export type DadosCartao = z.infer<typeof esquemaCartao>;
export type DadosPagamento = z.infer<typeof esquemaPagamento>;

export type DadosCategoria = z.infer<typeof esquemaCategoria>;
export type Categoria = DadosCategoria & { id: string; arquivada: boolean };
export interface Conta extends DadosConta {
  id: string;
  /** Saldo até hoje, já com o saldo inicial. */
  saldo: number;
  arquivada: boolean;
}

export interface Fatura {
  /** Mês em que fecha */
  mes: string;
  fecha: string;
  vence: string;
  status: "futura" | "aberta" | "fechada" | "paga";
  total: number;
  pago: number;
}
export interface FaturaDetalhada extends Fatura { compras: Lancamento[]; pagamentos: Lancamento[] }

export interface Cartao extends DadosCartao {
  id: string;
  arquivada: boolean;
  /** Limite menos tudo o que ainda não foi pago */
  disponivel: number;
  /** Da mais antiga para a mais nova; a aberta sempre está na lista */
  faturas: Fatura[];
}

export interface Graficos {
  /** `saldo` é o das contas no fim do mês, ou hoje se o mês não terminou */
  meses: { mes: string; entradas: number; saidas: number; saldo: number }[];
  /** Saídas do período, da maior para a menor */
  categorias: { categoriaId: string; total: number }[];
}

export interface Backup {
  arquivo: string;
  data: string;
  /** "HH:MM" */
  hora: string;
  tipo: "diario" | "manual" | "restauracao";
}

export interface Mes {
  mes: string;
  entradas: number;
  saidas: number;
  anterior: { entradas: number; saidas: number };
  /** Saldo de todas as contas até hoje, sem os cartões. Lançamento com data futura ainda não conta. */
  saldo: number;
  lancamentos: Lancamento[];
  /** No mês atual, inclui os atrasados de meses anteriores */
  previstos: Previsto[];
}
