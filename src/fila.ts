import { useSyncExternalStore } from "react";
import { api, FalhaDeRede, NaoAutorizado } from "./api.ts";
import type { Cartao, Categoria, Conta, DadosLancamento } from "../shared/tipos.ts";

// Lançamentos feitos sem conexão esperam aqui, neste aparelho, até o computador responder.
// Só ficam guardados eles e os nomes de contas, cartões e categorias. Saldos e histórico, nunca.

export interface Pendente {
  id: string;
  dados: DadosLancamento;
  parcelas: number;
  /** Mudou depois de guardado. O servidor precisa saber, porque a primeira versão pode já ter chegado. */
  corrigido?: boolean;
  /** Por que o servidor recusou. Fica parado até a pessoa corrigir. */
  erro?: string;
}

const FILA = "simplefi-fila", LISTAS = "simplefi-listas", MUDOU = "simplefi-fila-mudou";

function lerJson<T>(chave: string, padrao: T): T {
  try { return (JSON.parse(localStorage.getItem(chave) ?? "null") as T | null) ?? padrao; } catch { return padrao; }
}

let texto: string | null = null, atual: Pendente[] = [];
/** A mesma lista enquanto nada muda, como o React espera */
function ler(): Pendente[] {
  let novo: string | null = null;
  try { novo = localStorage.getItem(FILA); } catch { /* sem armazenamento */ }
  if (novo !== texto) { texto = novo; atual = lerJson<Pendente[]>(FILA, []); }
  return atual;
}
function gravar(lista: Pendente[]) {
  try { localStorage.setItem(FILA, JSON.stringify(lista)); } catch {
    throw new Error("Este aparelho não deixou guardar o lançamento. Tente de novo com o computador ligado.");
  }
  window.dispatchEvent(new Event(MUDOU));
}

export const fila = {
  ler,
  guardar(p: Pendente) { gravar([...ler().filter((x) => x.id !== p.id), p]); },
  /** Troca um que já estava guardado. Se já foi enviado, a correção é feita na lista normal. */
  corrigir(p: Pendente) {
    if (!ler().some((x) => x.id === p.id)) throw new Error("Este lançamento já foi enviado. Corrija pela lista de lançamentos.");
    gravar(ler().map((x) => x.id === p.id ? { ...p, corrigido: true, erro: undefined } : x));
  },
  tirar(id: string) { gravar(ler().filter((x) => x.id !== id)); },
};

function assinar(avisar: () => void) {
  window.addEventListener(MUDOU, avisar);
  window.addEventListener("storage", avisar); // outra aba
  return () => { window.removeEventListener(MUDOU, avisar); window.removeEventListener("storage", avisar); };
}
export const usePendentes = () => useSyncExternalStore(assinar, ler);

/** Se ainda é o que foi enviado, sem correção no meio. A lista é relida a cada mudança, então compara o conteúdo. */
const igual = (a: Pendente, b: Pendente) => JSON.stringify(a) === JSON.stringify(b);

let enviando: Promise<number> | null = null;
/** Envia o que está esperando e devolve quantos chegaram. */
export function enviarFila(): Promise<number> {
  enviando ??= (async () => {
    let enviados = 0;
    for (const p of ler()) {
      if (p.erro) continue;
      try {
        await api.criar(p.dados, p.parcelas, p.id, p.corrigido);
        // Corrigido enquanto era enviado: fica para a próxima vez
        if (ler().some((x) => igual(x, p))) { fila.tirar(p.id); enviados++; }
      } catch (e) {
        if (e instanceof FalhaDeRede || e instanceof NaoAutorizado) break;
        const erro = (e as Error).message;
        gravar(ler().map((x) => igual(x, p) ? { ...p, erro } : x));
      }
    }
    return enviados;
  })().finally(() => { enviando = null; });
  return enviando;
}

/** O que o formulário precisa para abrir sem o computador */
export interface Listas { categorias: Categoria[]; contas: Conta[]; cartoes: Cartao[] }

export const listas = {
  guardar({ categorias, contas, cartoes }: Listas) {
    try {
      localStorage.setItem(LISTAS, JSON.stringify({
        categorias: categorias.map((c) => ({ ...c, limite: null })),
        contas: contas.map((c) => ({ ...c, saldo: 0, saldoInicial: 0 })),
        cartoes: cartoes.map((c) => ({ ...c, limite: 0, disponivel: 0, faturas: [] })),
      } satisfies Listas));
    } catch { /* sem armazenamento: só não dá para lançar sem conexão */ }
  },
  ler: () => lerJson<Listas | null>(LISTAS, null),
};
