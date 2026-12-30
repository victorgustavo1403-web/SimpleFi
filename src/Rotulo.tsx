import {
  Archive, ArrowDownLeft, ArrowLeft, ArrowRightLeft, ArrowUpRight, Banknote, CalendarCheck, CalendarRange, Check, ChevronDown, ChevronUp, CirclePause, CirclePlay, CircleStop, CreditCard,
  DatabaseBackup, Download, FastForward, FileUp, FunnelX, History, KeyRound, LayoutList, ListChecks, LogIn, LockKeyholeOpen, Pencil, Plus, RotateCw, Send, SkipForward, SlidersHorizontal,
  Square, Table2, Undo2, WalletCards, X,
} from "lucide-react";
import type { ReactNode } from "react";

/** Cada ação tem um ícone só, igual em todas as telas. */
const ICONES = {
  Salvar: Check, Confirmar: Check, Cancelar: X, Voltar: ArrowLeft, Entrar: LogIn, "Tentar de novo": RotateCw, Desfazer: Undo2,
  "Este mês": CalendarCheck, "Nova conta": Plus, "Novo cartão": CreditCard, "Nova categoria": Plus, "Editar categorias": Pencil, "Editar cartão": Pencil,
  "Limpar filtro": FunnelX, "Limpar filtros": FunnelX, Filtrar: SlidersHorizontal, "Mostrar mais": ChevronDown, "Mostrar menos": ChevronUp,
  "Importar extrato": FileUp, "Escolher arquivo": FileUp, Importar: Check, "Lançar assim mesmo": Plus, "Enviar agora": Send, Arquivadas: Archive, "Cartões arquivados": Archive, "Ver em tabela": Table2, Período: CalendarRange,
  Todos: LayoutList, Entrada: ArrowDownLeft, Entradas: ArrowDownLeft, Saída: ArrowUpRight, Saídas: ArrowUpRight, Transferência: ArrowRightLeft, Transferências: ArrowRightLeft,
  "Só esta parcela": Square, "Esta e as próximas": ListChecks, "Pular desta vez": SkipForward, Pausar: CirclePause, Retomar: CirclePlay, Encerrar: CircleStop,
  "Antecipar pagamento": FastForward, "Pagar fatura": Banknote, "Baixar CSV": Download, Restaurar: History, "Fazer backup agora": DatabaseBackup,
  "Ativar PIN": KeyRound, "Trocar PIN": KeyRound, "Remover PIN": LockKeyholeOpen, Conta: WalletCards, Cartão: CreditCard,
} as const;
export type Acao = keyof typeof ICONES;

/** Ícone e texto de uma ação. Com `children`, muda só o texto. */
export function Rotulo({ acao, children }: { acao: Acao; children?: ReactNode }) {
  const Desenho = ICONES[acao];
  return <><Desenho className="acao-icone" aria-hidden="true" />{children ?? acao}</>;
}
