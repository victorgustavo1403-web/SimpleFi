import type {
  Backup, Cartao, Categoria, Conta, DadosCartao, DadosCategoria, DadosConta, DadosLancamento, DadosPagamento, Escopo, FaturaDetalhada, Graficos, ItemConferido, Lancamento, Mes, Recorrencia, Repeticao, ResultadoImportacao,
} from "../shared/tipos.ts";
import type { ItemExtrato } from "../shared/extrato.ts";

/** O computador não respondeu: o pedido pode ser guardado e enviado depois */
export class FalhaDeRede extends Error {}
/** Falta digitar o PIN */
export class NaoAutorizado extends Error {}

/** Evento da janela: o servidor pediu o PIN de novo */
export const BLOQUEADO = "simplefi-bloqueado";

async function pedir<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    // O pedido pode ter chegado e só a resposta se perdeu: repetir às cegas duplicaria o lançamento
    if (metodo !== "GET" && (e as Error).name === "TimeoutError")
      throw new FalhaDeRede("O computador demorou a responder. Confira se foi salvo antes de tentar de novo.");
    throw new FalhaDeRede("Sem conexão com o SimpleFi. Verifique se o computador está ligado.");
  }
  // O Tailscale responde assim quando o computador está ligado, mas o SimpleFi está fechado
  if (r.status >= 502 && r.status <= 504) throw new FalhaDeRede("O SimpleFi está fechado no computador.");
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => null);
  if (r.status === 401) {
    window.dispatchEvent(new Event(BLOQUEADO));
    throw new NaoAutorizado(dados?.erro ?? "Digite o PIN para continuar");
  }
  if (!r.ok || dados === null) throw new Error(dados?.erro ?? "Algo deu errado. Tente de novo.");
  return dados as T;
}

export const api = {
  pin: () => pedir<{ ativo: boolean; liberado: boolean }>("/pin"),
  entrar: (pin: string) => pedir<void>("/pin/entrar", "POST", { pin }),
  /** `novo` nulo remove o PIN */
  mudarPin: (atual: string, novo: string | null) => pedir<void>("/pin", "POST", { atual, novo }),
  graficos: (ate: string, meses: number) => pedir<Graficos>(`/graficos?ate=${ate}&meses=${meses}`),
  categorias: () => pedir<Categoria[]>("/categorias"),
  criarCategoria: (d: DadosCategoria) => pedir<Categoria>("/categorias", "POST", d),
  editarCategoria: (id: string, d: DadosCategoria) => pedir<Categoria>(`/categorias/${id}`, "PUT", d),
  moverCategoria: (id: string, passo: 1 | -1) => pedir<Categoria[]>(`/categorias/${id}/mover`, "POST", { passo }),
  arquivarCategoria: (id: string) => pedir<Categoria>(`/categorias/${id}/arquivar`, "POST"),
  reativarCategoria: (id: string) => pedir<Categoria>(`/categorias/${id}/reativar`, "POST"),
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
  conferirExtrato: (contaId: string, itens: ItemExtrato[]) => pedir<ItemConferido[]>("/importar/conferir", "POST", { contaId, itens }),
  importarExtrato: (contaId: string, itens: ItemConferido[]) => pedir<ResultadoImportacao>("/importar", "POST", { contaId, itens }),
  desfazerImportacao: (lote: string) => pedir<void>(`/importar/${lote}`, "DELETE"),
  /** Com mais de uma parcela, `valor` é o total da compra. O mesmo `id` nunca cria dois lançamentos. */
  criar: (d: DadosLancamento, parcelas: number, id: string, corrigido = false) => pedir<Lancamento>("/lancamentos", "POST", { ...d, parcelas, id, corrigido }),
  editar: (id: string, d: DadosLancamento, escopo: Escopo = "esta") => pedir<Lancamento>(`/lancamentos/${id}?escopo=${escopo}`, "PUT", d),
  excluir: (id: string, escopo: Escopo = "esta") => pedir<void>(`/lancamentos/${id}?escopo=${escopo}`, "DELETE"),
  restaurar: (id: string) => pedir<Lancamento>(`/lancamentos/${id}/restaurar`, "POST"),
};
