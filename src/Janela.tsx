import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";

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

interface Props { titulo: string; aoEnviar: (e: FormEvent) => void; aoFechar: () => void; children: ReactNode }

export function Janela({ titulo, aoEnviar, aoFechar, children }: Props) {
  const janela = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = janela.current!;
    d.showModal();
    return () => d.close();
  }, []);

  return (
    <dialog
      ref={janela}
      className="janela"
      aria-labelledby="titulo-form"
      onCancel={(e) => { e.preventDefault(); aoFechar(); }}
      onMouseDown={(e) => { if (e.target === janela.current) aoFechar(); }}
    >
      <form className="form" onSubmit={aoEnviar} noValidate>
        <div className="bolinhas" aria-hidden="true"><i /><i /><i /></div>
        <button type="button" className="botao-icone form-fechar" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button>
        <h2 id="titulo-form">{titulo}</h2>
        {children}
      </form>
    </dialog>
  );
}
