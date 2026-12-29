import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Trash2, X } from "lucide-react";
import { centavosParaCampo, lerValor } from "../shared/dinheiro.ts";
import { esquemaLancamento } from "../shared/tipos.ts";
import type { Categoria, Conta, DadosLancamento, Lancamento, Tipo } from "../shared/tipos.ts";

interface Props {
  categorias: Categoria[];
  contas: Conta[];
  dataInicial: string;
  editando: Lancamento | null;
  aoSalvar: (d: DadosLancamento) => Promise<void>;
  aoExcluir: () => Promise<void>;
  aoFechar: () => void;
}

export function FormLancamento({ categorias, contas, dataInicial, editando, aoSalvar, aoExcluir, aoFechar }: Props) {
  const janela = useRef<HTMLDialogElement>(null);
  const [tipo, setTipo] = useState<Tipo>(editando?.tipo ?? "saida");
  const [valor, setValor] = useState(editando ? centavosParaCampo(editando.valor) : "");
  const [descricao, setDescricao] = useState(editando?.descricao ?? "");
  const [categoriaId, setCategoriaId] = useState(editando?.categoriaId ?? "");
  const [contaId, setContaId] = useState(editando?.contaId ?? contas[0]?.id ?? "");
  const [data, setData] = useState(editando?.data ?? dataInicial);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const d = janela.current!;
    d.showModal();
    return () => d.close();
  }, []);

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

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    const centavos = lerValor(valor);
    if (centavos === null) return setErro("Informe um valor, como 45,90");
    const r = esquemaLancamento.safeParse({ tipo, valor: centavos, descricao, categoriaId, contaId, data });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(() => aoSalvar(r.data));
  }

  return (
    <dialog
      ref={janela}
      className="janela"
      aria-labelledby="titulo-form"
      onCancel={(e) => { e.preventDefault(); aoFechar(); }}
      onMouseDown={(e) => { if (e.target === janela.current) aoFechar(); }}
    >
      <form className="form" onSubmit={enviar} noValidate>
        <div className="bolinhas" aria-hidden="true"><i /><i /><i /></div>
        <button type="button" className="botao-icone form-fechar" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button>
        <h2 id="titulo-form">{editando ? "Editar lançamento" : "Novo lançamento"}</h2>

        <div className="segmentos" role="group" aria-label="Tipo">
          {(["saida", "entrada"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tipo === t}
              onClick={() => { if (t !== tipo) { setTipo(t); setCategoriaId(""); } }}>
              {t === "saida" ? "Saída" : "Entrada"}
            </button>
          ))}
        </div>

        <label className="campo campo-valor">
          <span>Valor (R$)</span>
          <input autoFocus inputMode="decimal" autoComplete="off" placeholder="0,00" value={valor}
            onChange={(e) => setValor(e.target.value)} />
        </label>

        <fieldset className="campo">
          <legend>Categoria</legend>
          <div className="opcoes">
            {categorias.filter((c) => c.tipo === tipo).map((c) => (
              <label key={c.id} className="opcao">
                <input type="radio" name="categoria" value={c.id} checked={categoriaId === c.id}
                  onChange={() => setCategoriaId(c.id)} />
                <i style={{ background: c.cor }} />{c.nome}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="form-linha">
          <label className="campo">
            <span>Descrição (opcional)</span>
            <input value={descricao} maxLength={120} onChange={(e) => setDescricao(e.target.value)} />
          </label>
          <label className="campo campo-data">
            <span>Data</span>
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>

        {contas.length > 1 && (
          <label className="campo">
            <span>Conta</span>
            <select value={contaId} onChange={(e) => setContaId(e.target.value)}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        )}

        {erro && <p className="erro" role="alert">{erro}</p>}

        <div className="form-acoes">
          {editando && (
            <button type="button" className="botao-icone perigo" disabled={ocupado} aria-label="Excluir lançamento"
              onClick={() => void executar(aoExcluir)}><Trash2 size={18} /></button>
          )}
          <button type="button" className="botao contorno" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="botao" disabled={ocupado}>Salvar</button>
        </div>
      </form>
    </dialog>
  );
}
