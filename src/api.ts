import type {
  Cartao, Categoria, Conta, DadosCartao, DadosConta, DadosLancamento, DadosPagamento, FaturaDetalhada, Lancamento, Mes,
} from "../shared/tipos.ts";

async function pedir<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error("Sem conexão com o SimpleFi. Verifique se o computador está ligado.");
  }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => null);
  if (!r.ok || dados === null) throw new Error(dados?.erro ?? "Algo deu errado. Tente de novo.");
  return dados as T;
}

export const api = {
  categorias: () => pedir<Categoria[]>("/categorias"),
  contas: () => pedir<Conta[]>("/contas"),
  criarConta: (d: DadosConta) => pedir<Conta>("/contas", "POST", d),
  editarConta: (id: string, d: DadosConta) => pedir<Conta>(`/contas/${id}`, "PUT", d),
  arquivarConta: (id: string) => pedir<Conta>(`/contas/${id}/arquivar`, "POST"),
  reativarConta: (id: string) => pedir<Conta>(`/contas/${id}/reativar`, "POST"),
  cartoes: () => pedir<Cartao[]>("/cartoes"),
  criarCartao: (d: DadosCartao) => pedir<Cartao>("/cartoes", "POST", d),
  editarCartao: (id: string, d: DadosCartao) => pedir<Cartao>(`/cartoes/${id}`, "PUT", d),
  fatura: (id: string, mes: string) => pedir<FaturaDetalhada>(`/cartoes/${id}/faturas/${mes}`),
  pagarFatura: (id: string, mes: string, d: DadosPagamento) => pedir<Lancamento>(`/cartoes/${id}/faturas/${mes}/pagamentos`, "POST", d),
  mes: (mes: string) => pedir<Mes>(`/meses/${mes}`),
  criar: (d: DadosLancamento) => pedir<Lancamento>("/lancamentos", "POST", d),
  editar: (id: string, d: DadosLancamento) => pedir<Lancamento>(`/lancamentos/${id}`, "PUT", d),
  excluir: (id: string) => pedir<void>(`/lancamentos/${id}`, "DELETE"),
  restaurar: (id: string) => pedir<Lancamento>(`/lancamentos/${id}/restaurar`, "POST"),
};
