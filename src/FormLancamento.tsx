import { useState } from "react";
import type { FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Janela, useAcao } from "./Janela.tsx";
import { centavosParaCampo, formatarCentavos, lerValor } from "../shared/dinheiro.ts";
import { datasDaFatura, faturaDaCompra } from "../shared/cartao.ts";
import { dataLocal, diaMes } from "../shared/datas.ts";
import { dividirParcelas, MAX_PARCELAS } from "../shared/parcelas.ts";
import { FREQUENCIAS } from "../shared/recorrencia.ts";
import { esquemaLancamento, esquemaRepeticao } from "../shared/tipos.ts";
import type {
  Cartao, Categoria, Conta, DadosLancamento, Escopo, Frequencia, Lancamento, Previsto, Recorrencia, Repeticao, Tipo,
} from "../shared/tipos.ts";

export type Modo =
  | { tipo: "novo" }
  | { tipo: "editar"; lancamento: Lancamento }
  | { tipo: "confirmar"; previsto: Previsto }
  | { tipo: "recorrente"; recorrencia: Recorrencia };

export interface Opcoes { parcelas: number; escopo: Escopo; repeticao: Repeticao | null }

interface Props {
  categorias: Categoria[];
  contas: Conta[];
  cartoes: Cartao[];
  /** Conta ou cartão usado no último lançamento */
  ultimaConta: string | null;
  dataInicial: string;
  modo: Modo;
  /** Outras ações deste modo, como pular ou pausar */
  acoes?: { rotulo: string; executar: () => Promise<void> }[];
  aoSalvar: (d: DadosLancamento, opcoes: Opcoes) => Promise<void>;
  aoExcluir: (escopo: Escopo) => Promise<void>;
  aoFechar: () => void;
}

export function FormLancamento({ categorias, contas, cartoes, ultimaConta, dataInicial, modo, acoes, aoSalvar, aoExcluir, aoFechar }: Props) {
  const editando = modo.tipo === "editar" ? modo.lancamento : null;
  const recorrencia = modo.tipo === "recorrente" ? modo.recorrencia : null;
  const base: DadosLancamento | null = editando ?? recorrencia ?? (modo.tipo === "confirmar" ? modo.previsto : null);
  const dataBase = recorrencia?.proxima ?? base?.data ?? dataInicial;
  // Contas arquivadas só aparecem se o lançamento em edição já estiver nelas
  const usadas = [editando?.contaId, editando?.tipo === "transferencia" ? editando.contaDestinoId : undefined];
  const opcoes = contas.filter((c) => !c.arquivada || usadas.includes(c.id));
  const ativas = contas.filter((c) => !c.arquivada);
  const opcoesCartao = cartoes.filter((c) => !c.arquivada || usadas.includes(c.id));
  const [tipo, setTipo] = useState<Tipo>(base?.tipo ?? "saida");
  const [valor, setValor] = useState(base ? centavosParaCampo(base.valor) : "");
  const [descricao, setDescricao] = useState(base?.descricao ?? "");
  const [categoriaId, setCategoriaId] = useState(base && base.tipo !== "transferencia" ? base.categoriaId : "");
  const [contaId, setContaId] = useState(
    base?.contaId ?? [...ativas, ...opcoesCartao].find((c) => c.id === ultimaConta)?.id ?? ativas[0]?.id ?? "");
  const [contaDestinoId, setContaDestinoId] = useState(base?.tipo === "transferencia" ? base.contaDestinoId : "");
  const [data, setData] = useState(dataBase);
  const [frequencia, setFrequencia] = useState<Frequencia | "">(recorrencia?.frequencia ?? "");
  const [fim, setFim] = useState(recorrencia?.fim ?? "");
  const [parcelas, setParcelas] = useState(1);
  const [escopo, setEscopo] = useState<Escopo>("esta");
  const parcelado = Boolean(editando?.compraId); // parcela já lançada: data e cartão não mudam
  const { erro, setErro, ocupado, executar } = useAcao();
  const tipos: [Tipo, string][] = [["saida", "Saída"], ["entrada", "Entrada"]];
  if (opcoes.length > 1) tipos.push(["transferencia", "Transferência"]);

  const cartao = tipo === "saida" ? opcoesCartao.find((c) => c.id === contaId) : undefined;
  const mesmaCompra = editando?.fatura && editando.contaId === contaId && editando.data === data;
  const vence = cartao && data
    ? datasDaFatura(mesmaCompra ? editando.fatura! : faturaDaCompra(data, cartao.fechamento), cartao).vence : "";
  const podeParcelar = cartao && modo.tipo === "novo" && !frequencia;
  const quantas = podeParcelar ? parcelas : 1;
  const total = lerValor(valor) ?? 0;
  const divisao = quantas > 1 && total >= quantas ? dividirParcelas(total, quantas) : null;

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
    let repeticao: Repeticao | null = null;
    if (frequencia && quantas === 1) {
      const rep = esquemaRepeticao.safeParse({ frequencia, fim: fim || null });
      if (!rep.success) return setErro(rep.error.issues[0]?.message ?? "Confira a repetição");
      repeticao = rep.data;
      // Sem mudar a próxima data, mantém o início original: ele guarda o dia certo (31, por exemplo)
      if (recorrencia && data === dataBase && frequencia === recorrencia.frequencia) r.data.data = recorrencia.data;
    }
    void executar(() => aoSalvar(r.data, { parcelas: quantas, escopo, repeticao }));
  }

  const titulo = parcelado ? `Editar parcela ${editando!.parcela}/${editando!.parcelas}`
    : { novo: "Novo lançamento", editar: "Editar lançamento", confirmar: "Confirmar previsto", recorrente: "Editar recorrente" }[modo.tipo];

  return (
    <Janela titulo={titulo} aoEnviar={enviar} aoFechar={aoFechar}>
        {parcelado && editando!.parcela! < editando!.parcelas! && (
          <div className="segmentos" role="group" aria-label="O que alterar">
            {([["esta", "Só esta parcela"], ["proximas", "Esta e as próximas"]] as const).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={escopo === v} onClick={() => setEscopo(v)}>{r}</button>
            ))}
          </div>
        )}
        {!parcelado && <div className="segmentos" role="group" aria-label="Tipo">
          {tipos.map(([t, rotulo]) => (
            <button key={t} type="button" aria-pressed={tipo === t}
              onClick={() => { if (t !== tipo) trocarTipo(t); }}>
              {rotulo}
            </button>
          ))}
        </div>}

        <label className="campo campo-valor">
          <span>{parcelado ? "Valor da parcela (R$)" : quantas > 1 ? "Valor total (R$)" : "Valor (R$)"}</span>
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
            <span>{recorrencia ? "Próxima data" : "Data"}</span>
            <input type="date" disabled={parcelado} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>

        {(opcoes.length > 1 || (tipo === "saida" && opcoesCartao.length > 0)) && (
          <div className={tipo === "transferencia" ? "form-metades" : undefined}>
            <label className="campo">
              <span>{tipo === "transferencia" ? "De" : "Conta"}</span>
              <select disabled={parcelado} value={contaId} onChange={(e) => setContaId(e.target.value)}>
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

        {podeParcelar && (
          <label className="campo">
            <span>Parcelas</span>
            <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
              <option value={1}>À vista</option>
              {Array.from({ length: MAX_PARCELAS - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2}x</option>)}
            </select>
          </label>
        )}
        {divisao && (
          <p className="form-nota">
            {divisao[0] === divisao[1]
              ? `${quantas} parcelas de ${formatarCentavos(divisao[0]!)}.`
              : `Primeira parcela de ${formatarCentavos(divisao[0]!)} e ${quantas === 2 ? "a segunda" : `as outras ${quantas - 1}`} de ${formatarCentavos(divisao[1]!)}.`}
          </p>
        )}
        {(recorrencia || (modo.tipo === "novo" && quantas === 1)) && (
          <div className={frequencia ? "form-metades" : undefined}>
            <label className="campo">
              <span>Repetir</span>
              <select value={frequencia} onChange={(e) => setFrequencia(e.target.value as Frequencia | "")}>
                {!recorrencia && <option value="">Não repetir</option>}
                {Object.entries(FREQUENCIAS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </select>
            </label>
            {frequencia && (
              <label className="campo">
                <span>Até (opcional)</span>
                <input type="date" min={data} value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
            )}
          </div>
        )}
        {frequencia && modo.tipo === "novo" && (
          <p className="form-nota">
            {data <= dataLocal() ? "Este já entra como lançamento. Os próximos aparecem como previstos até você confirmar."
              : "Aparece como previsto até você confirmar."}
          </p>
        )}
        {recorrencia && <p className="form-nota">A mudança vale para os previstos. O que já foi confirmado não muda.</p>}
        {vence && !recorrencia && <p className="form-nota">{quantas > 1 ? "A primeira entra" : "Entra"} na fatura que vence em {diaMes(vence)}.</p>}
        {parcelado && <p className="form-nota">Para mudar a data ou o cartão, exclua as parcelas e lance a compra de novo.</p>}

        {erro && <p className="erro" role="alert">{erro}</p>}

        {acoes && (
          <div className="form-extras">
            {acoes.map((a) => (
              <button key={a.rotulo} type="button" className="link" disabled={ocupado} onClick={() => void executar(a.executar)}>{a.rotulo}</button>
            ))}
          </div>
        )}
        <div className="form-acoes">
          {editando && (
            <button type="button" className="botao-icone perigo" disabled={ocupado} aria-label={!parcelado ? "Excluir lançamento" : escopo === "esta" ? "Excluir só esta parcela" : "Excluir esta e as próximas parcelas"}
              onClick={() => void executar(() => aoExcluir(escopo))}><Trash2 size={18} /></button>
          )}
          <button type="button" className="botao contorno" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="botao" disabled={ocupado}>{modo.tipo === "confirmar" ? "Confirmar" : "Salvar"}</button>
        </div>
    </Janela>
  );
}
