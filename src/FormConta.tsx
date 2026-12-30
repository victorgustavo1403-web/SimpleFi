import { useState } from "react";
import type { FormEvent } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { Rotulo } from "./Rotulo.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { centavosParaCampo, lerSaldo } from "../shared/dinheiro.ts";
import { esquemaConta } from "../shared/tipos.ts";
import type { Conta, DadosConta } from "../shared/tipos.ts";

interface Props {
  editando: Conta | null;
  aoSalvar: (d: DadosConta) => Promise<void>;
  aoArquivar: () => Promise<void>;
  aoReativar: () => Promise<void>;
  aoFechar: () => void;
}

export function FormConta({ editando, aoSalvar, aoArquivar, aoReativar, aoFechar }: Props) {
  const [nome, setNome] = useState(editando?.nome ?? "");
  const [saldo, setSaldo] = useState(editando ? centavosParaCampo(editando.saldoInicial) : "");
  const { erro, setErro, ocupado, executar } = useAcao();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    const saldoInicial = lerSaldo(saldo);
    if (saldoInicial === null) return setErro("Informe um saldo, como 150,00 ou -20,00");
    const r = esquemaConta.safeParse({ nome, saldoInicial });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(() => aoSalvar(r.data));
  }

  return (
    <Janela titulo={editando ? "Editar conta" : "Nova conta"} aoEnviar={enviar} aoFechar={aoFechar}>
      <label className="campo">
        <span>Nome</span>
        <input data-foco autoComplete="off" maxLength={40} placeholder="Banco, carteira, poupança" value={nome}
          onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo">
        <span>Saldo inicial (R$)</span>
        <input autoComplete="off" placeholder="0,00" value={saldo} onChange={(e) => setSaldo(e.target.value)} />
      </label>
      <p className="form-nota">É quanto havia na conta antes do primeiro lançamento registrado aqui.</p>

      {erro && <p className="erro" role="alert">{erro}</p>}

      <div className="form-acoes">
        {editando && (
          <button type="button" className="botao-icone" disabled={ocupado}
            aria-label={editando.arquivada ? "Reativar conta" : "Arquivar conta"} title={editando.arquivada ? "Reativar conta" : "Arquivar conta"}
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
