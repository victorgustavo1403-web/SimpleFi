import { useState } from "react";
import type { FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Janela, useAcao } from "./Janela.tsx";
import { centavosParaCampo, lerValor } from "../shared/dinheiro.ts";
import { datasDaFatura, faturaDaCompra } from "../shared/cartao.ts";
import { diaMes } from "../shared/datas.ts";
import { esquemaLancamento } from "../shared/tipos.ts";
import type { Cartao, Categoria, Conta, DadosLancamento, Lancamento, Tipo } from "../shared/tipos.ts";

interface Props {
  categorias: Categoria[];
  contas: Conta[];
  cartoes: Cartao[];
  /** Conta ou cartão usado no último lançamento */
  ultimaConta: string | null;
  dataInicial: string;
  editando: Lancamento | null;
  aoSalvar: (d: DadosLancamento) => Promise<void>;
  aoExcluir: () => Promise<void>;
  aoFechar: () => void;
}

export function FormLancamento({ categorias, contas, cartoes, ultimaConta, dataInicial, editando, aoSalvar, aoExcluir, aoFechar }: Props) {
  // Contas arquivadas só aparecem se o lançamento em edição já estiver nelas
  const usadas = [editando?.contaId, editando?.tipo === "transferencia" ? editando.contaDestinoId : undefined];
  const opcoes = contas.filter((c) => !c.arquivada || usadas.includes(c.id));
  const ativas = contas.filter((c) => !c.arquivada);
  const opcoesCartao = cartoes.filter((c) => !c.arquivada || usadas.includes(c.id));
  const [tipo, setTipo] = useState<Tipo>(editando?.tipo ?? "saida");
  const [valor, setValor] = useState(editando ? centavosParaCampo(editando.valor) : "");
  const [descricao, setDescricao] = useState(editando?.descricao ?? "");
  const [categoriaId, setCategoriaId] = useState(editando && editando.tipo !== "transferencia" ? editando.categoriaId : "");
  const [contaId, setContaId] = useState(
    editando?.contaId ?? [...ativas, ...opcoesCartao].find((c) => c.id === ultimaConta)?.id ?? ativas[0]?.id ?? "");
  const [contaDestinoId, setContaDestinoId] = useState(editando?.tipo === "transferencia" ? editando.contaDestinoId : "");
  const [data, setData] = useState(editando?.data ?? dataInicial);
  const { erro, setErro, ocupado, executar } = useAcao();
  const tipos: [Tipo, string][] = [["saida", "Saída"], ["entrada", "Entrada"]];
  if (opcoes.length > 1) tipos.push(["transferencia", "Transferência"]);

  const cartao = tipo === "saida" ? opcoesCartao.find((c) => c.id === contaId) : undefined;
  const vence = cartao && data ? datasDaFatura(faturaDaCompra(data, cartao.fechamento), cartao).vence : "";

  function trocarTipo(novo: Tipo) {
    setTipo(novo);
    setCategoriaId("");
    if (novo !== "saida" && cartao) setContaId(ativas[0]?.id ?? ""); // cartão só recebe compras
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    const centavos = lerValor(valor);
    if (centavos === null) return setErro("Informe um valor, como 45,90");
    const r = esquemaLancamento.safeParse({ tipo, valor: centavos, descricao, categoriaId, contaId, contaDestinoId, data });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(() => aoSalvar(r.data));
  }

  return (
    <Janela titulo={editando ? "Editar lançamento" : "Novo lançamento"} aoEnviar={enviar} aoFechar={aoFechar}>
        <div className="segmentos" role="group" aria-label="Tipo">
          {tipos.map(([t, rotulo]) => (
            <button key={t} type="button" aria-pressed={tipo === t}
              onClick={() => { if (t !== tipo) trocarTipo(t); }}>
              {rotulo}
            </button>
          ))}
        </div>

        <label className="campo campo-valor">
          <span>Valor (R$)</span>
          <input autoFocus inputMode="decimal" autoComplete="off" placeholder="0,00" value={valor}
            onChange={(e) => setValor(e.target.value)} />
        </label>

        {tipo !== "transferencia" && <fieldset className="campo">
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
        </fieldset>}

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

        {(opcoes.length > 1 || (tipo === "saida" && opcoesCartao.length > 0)) && (
          <div className={tipo === "transferencia" ? "form-metades" : undefined}>
            <label className="campo">
              <span>{tipo === "transferencia" ? "De" : "Conta"}</span>
              <select value={contaId} onChange={(e) => setContaId(e.target.value)}>
                {opcoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                {tipo === "saida" && opcoesCartao.length > 0 && (
                  <optgroup label="Cartões de crédito">
                    {opcoesCartao.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
            {tipo === "transferencia" && (
              <label className="campo">
                <span>Para</span>
                <select value={contaDestinoId} onChange={(e) => setContaDestinoId(e.target.value)}>
                  <option value="">Escolha</option>
                  {opcoes.map((c) => <option key={c.id} value={c.id} disabled={c.id === contaId}>{c.nome}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        {vence && <p className="form-nota">Entra na fatura que vence em {diaMes(vence)}.</p>}

        {erro && <p className="erro" role="alert">{erro}</p>}

        <div className="form-acoes">
          {editando && (
            <button type="button" className="botao-icone perigo" disabled={ocupado} aria-label="Excluir lançamento"
              onClick={() => void executar(aoExcluir)}><Trash2 size={18} /></button>
          )}
          <button type="button" className="botao contorno" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="botao" disabled={ocupado}>Salvar</button>
        </div>
    </Janela>
  );
}
