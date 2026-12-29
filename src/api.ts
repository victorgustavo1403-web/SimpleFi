import type {
  Backup, Cartao, Categoria, Conta, DadosCartao, DadosConta, DadosLancamento, DadosPagamento, Escopo, FaturaDetalhada, Lancamento, Mes, Recorrencia, Repeticao,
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
  recorrentes: () => pedir<Recorrencia[]>("/recorrentes"),
  criarRecorrente: (d: DadosLancamento & Repeticao) => pedir<Recorrencia>("/recorrentes", "POST", d),
  editarRecorrente: (id: string, d: DadosLancamento & Repeticao) => pedir<Recorrencia>(`/recorrentes/${id}`, "PUT", d),
  confirmarPrevisto: (id: string, prevista: string, d: DadosLancamento) => pedir<Lancamento>(`/recorrentes/${id}/confirmar`, "POST", { ...d, prevista }),
  pularPrevisto: (id: string, prevista: string) => pedir<void>(`/recorrentes/${id}/pular`, "POST", { prevista }),
  despularPrevisto: (id: string, prevista: string) => pedir<void>(`/recorrentes/${id}/despular`, "POST", { prevista }),
  pausarRecorrente: (id: string) => pedir<void>(`/recorrentes/${id}/pausar`, "POST"),
  retomarRecorrente: (id: string) => pedir<void>(`/recorrentes/${id}/retomar`, "POST"),
  encerrarRecorrente: (id: string) => pedir<void>(`/recorrentes/${id}`, "DELETE"),
  restaurarRecorrente: (id: string) => pedir<Recorrencia>(`/recorrentes/${id}/restaurar`, "POST"),
  backups: () => pedir<Backup[]>("/backups"),
  fazerBackup: () => pedir<Backup>("/backups", "POST"),
  restaurarBackup: (arquivo: string) => pedir<void>(`/backups/${arquivo}/restaurar`, "POST"),
  mes: (mes: string) => pedir<Mes>(`/meses/${mes}`),
  /** Com mais de uma parcela, `valor` é o total da compra */
  criar: (d: DadosLancamento, parcelas = 1) => pedir<Lancamento>("/lancamentos", "POST", { ...d, parcelas }),
  editar: (id: string, d: DadosLancamento, escopo: Escopo = "esta") => pedir<Lancamento>(`/lancamentos/${id}?escopo=${escopo}`, "PUT", d),
  excluir: (id: string, escopo: Escopo = "esta") => pedir<void>(`/lancamentos/${id}?escopo=${escopo}`, "DELETE"),
  restaurar: (id: string) => pedir<Lancamento>(`/lancamentos/${id}/restaurar`, "POST"),
};
