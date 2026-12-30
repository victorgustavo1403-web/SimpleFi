import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";
import { despedir } from "./movimento.ts";
import { LugarDaLista } from "./Seletor.tsx";

/** Executa uma ação do formulário, travando os botões e mostrando o erro se falhar. */
export function useAcao() {
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }
  return { erro, setErro, ocupado, setOcupado, executar };
}

interface Props { titulo: string; larga?: boolean; aoEnviar: (e: FormEvent) => void; aoFechar: () => void; children: ReactNode }

export function Janela({ titulo, larga, aoEnviar, aoFechar, children }: Props) {
  const janela = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = janela.current!;
    d.showModal();
    // Sem isto o foco (e o contorno dele) cairia no X. No toque, focar um campo abriria o teclado sem a pessoa pedir.
    const campo = matchMedia("(hover: hover)").matches ? d.querySelector<HTMLElement>("[data-foco]") : null;
    (campo ?? d.querySelector<HTMLElement>("h2"))?.focus();
    return () => d.close();
  }, []);

  // Antes de sair da página, enquanto ainda dá para copiar
  useLayoutEffect(() => {
    const d = janela.current!;
    return () => { 
      if (!d.open) return;
      const rolado = d.querySelector(".form")?.scrollTop ?? 0;
      despedir(d, (copia) => { copia.popover = "manual"; copia.showPopover(); copia.querySelector(".form")?.scrollTo(0, rolado); });
     };
  }, []);

  return (
    <dialog
      ref={janela}
      className={larga ? "janela larga" : "janela"}
      aria-labelledby="titulo-form"
      onCancel={(e) => { e.preventDefault(); aoFechar(); }}
      onMouseDown={(e) => { if (e.target === janela.current) aoFechar(); }}
    >
      <form className="form" onSubmit={aoEnviar} noValidate>
        <button type="button" className="botao-icone form-fechar" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button>
        <h2 id="titulo-form" tabIndex={-1}>{titulo}</h2>
        <LugarDaLista value={janela}>{children}</LugarDaLista>
      </form>
    </dialog>
  );
}
