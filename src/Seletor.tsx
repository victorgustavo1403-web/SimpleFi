import { createContext, useContext, useId } from "react";
import type { RefObject } from "react";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

/** Onde a lista abre. Dentro de uma janela precisa ser nela mesma: o resto da página fica inacessível. */
export const LugarDaLista = createContext<RefObject<HTMLElement | null> | undefined>(undefined);

export interface Opcao<T> { valor: T; rotulo: string }
interface Props<T> {
  rotulo: string;
  valor: T;
  /** Sem opção com este valor, aparece `vazio` */
  opcoes: Opcao<T>[];
  /** Segundo grupo, com título */
  grupo?: { titulo: string; opcoes: Opcao<T>[] };
  vazio?: string;
  /** Números curtos lado a lado, como em um calendário */
  grade?: boolean;
  desabilitado?: boolean;
  aoMudar: (valor: T) => void;
}

export function Seletor<T extends string | number>({ rotulo, valor, opcoes, grupo, vazio = "Escolha", grade, desabilitado, aoMudar }: Props<T>) {
  const id = useId();
  const lugar = useContext(LugarDaLista);
  const atual = [...opcoes, ...(grupo?.opcoes ?? [])].find((o) => o.valor === valor);
  const item = (o: Opcao<T>) => (
    <Select.Item key={o.valor} value={o.valor} className="lista-item">
      <Select.ItemText>{o.rotulo}</Select.ItemText>
      {!grade && <Select.ItemIndicator className="lista-marca"><Check size={16} /></Select.ItemIndicator>}
    </Select.Item>
  );
  return (
    <div className="campo">
      <span id={id}>{rotulo}</span>
      <Select.Root value={atual ? valor : null} disabled={desabilitado} modal={false} onValueChange={(v) => { if (v !== null) aoMudar(v as T); }}>
        <Select.Trigger className="seletor" aria-labelledby={id}>
          <Select.Value>{() => <span className={atual ? undefined : "vazia"}>{atual?.rotulo ?? vazio}</span>}</Select.Value>
          <Select.Icon className="seletor-seta"><ChevronDown size={18} /></Select.Icon>
        </Select.Trigger>
        <Select.Portal container={lugar}>
          <Select.Positioner className="lista-lugar" sideOffset={6} alignItemWithTrigger={false} collisionPadding={12}>
            <Select.Popup className={grade ? "lista lista-grade" : "lista"}>
              <Select.List className="lista-itens" aria-labelledby={id}>
                {opcoes.map(item)}
                {grupo && grupo.opcoes.length > 0 && (
                  <Select.Group>
                    <Select.GroupLabel className="lista-titulo">{grupo.titulo}</Select.GroupLabel>
                    {grupo.opcoes.map(item)}
                  </Select.Group>
                )}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
