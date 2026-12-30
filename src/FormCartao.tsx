import { useState } from "react";
import type { FormEvent } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { Rotulo } from "./Rotulo.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { Seletor } from "./Seletor.tsx";
import { centavosParaCampo, lerValor } from "../shared/dinheiro.ts";
import { esquemaCartao } from "../shared/tipos.ts";
import type { Cartao, DadosCartao } from "../shared/tipos.ts";

interface Props {
  editando: Cartao | null;
  aoSalvar: (d: DadosCartao) => Promise<void>;
  aoArquivar: () => Promise<void>;
  aoReativar: () => Promise<void>;
  aoFechar: () => void;
}

const DIAS = Array.from({ length: 31 }, (_, i) => ({ valor: i + 1, rotulo: String(i + 1) }));

export function FormCartao({ editando, aoSalvar, aoArquivar, aoReativar, aoFechar }: Props) {
  const [nome, setNome] = useState(editando?.nome ?? "");
  const [limite, setLimite] = useState(editando ? centavosParaCampo(editando.limite) : "");
  const [fechamento, setFechamento] = useState(editando?.fechamento ?? 0);
  const [vencimento, setVencimento] = useState(editando?.vencimento ?? 0);
  const { erro, setErro, ocupado, executar } = useAcao();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    const centavos = lerValor(limite);
    if (nome.trim() && centavos === null) return setErro("Informe o limite, como 2.000,00");
    if (nome.trim() && (!fechamento || !vencimento)) return setErro("Escolha os dias de fechamento e de vencimento");
    const r = esquemaCartao.safeParse({ nome, limite: centavos, fechamento, vencimento });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(() => aoSalvar(r.data));
  }

  const rotuloArquivo = editando?.arquivada ? "Reativar cartão" : "Arquivar cartão";
  return (
    <Janela titulo={editando ? "Editar cartão" : "Novo cartão"} aoEnviar={enviar} aoFechar={aoFechar}>
      <label className="campo">
        <span>Nome</span>
        <input data-foco autoComplete="off" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo">
        <span>Limite (R$)</span>
        <input inputMode="decimal" autoComplete="off" placeholder="0,00" value={limite} onChange={(e) => setLimite(e.target.value)} />
      </label>
      <div className="form-metades">
        <Seletor rotulo="Fecha no dia" grade valor={fechamento} opcoes={DIAS} aoMudar={setFechamento} />
        <Seletor rotulo="Vence no dia" grade valor={vencimento} opcoes={DIAS} aoMudar={setVencimento} />
      </div>
      <p className="form-nota">Compra feita no dia do fechamento entra na fatura seguinte.</p>

      {erro && <p className="erro" role="alert">{erro}</p>}

      <div className="form-acoes">
        {editando && (
          <button type="button" className="botao-icone" disabled={ocupado} aria-label={rotuloArquivo} title={rotuloArquivo}
            onClick={() => void executar(editando.arquivada ? aoReativar : aoArquivar)}>
            {editando.arquivada ? <ArchiveRestore size={18} /> : <Archive size={18} />}
          </button>
        )}
        <button type="button" className="botao contorno" onClick={aoFechar}><Rotulo acao="Cancelar" /></button>
        <button type="submit" className="botao" disabled={ocupado}><Rotulo acao="Salvar" /></button>
      </div>
    </Janela>
  );
}
