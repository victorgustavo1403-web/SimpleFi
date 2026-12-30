import { useState } from "react";
import type { FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Rotulo } from "./Rotulo.tsx";
import type { Acao } from "./Rotulo.tsx";
import type { Pendente } from "./fila.ts";
import { Icone } from "./Icone.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { Seletor } from "./Seletor.tsx";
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
  | { tipo: "pendente"; pendente: Pendente }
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
  /** Fica no aparelho até haver conexão: não dá para repetir */
  semConexao?: boolean;
  /** Outras ações deste modo, como pular ou pausar */
  acoes?: { rotulo: Acao; executar: () => Promise<void> }[];
  aoSalvar: (d: DadosLancamento, opcoes: Opcoes) => Promise<void>;
  aoExcluir: (escopo: Escopo) => Promise<void>;
  aoFechar: () => void;
}

const emLista = (c: { id: string; nome: string }) => ({ valor: c.id, rotulo: c.nome });

export function FormLancamento({ categorias, contas, cartoes, ultimaConta, dataInicial, modo, semConexao, acoes, aoSalvar, aoExcluir, aoFechar }: Props) {
  const editando = modo.tipo === "editar" ? modo.lancamento : null;
  const recorrencia = modo.tipo === "recorrente" ? modo.recorrencia : null;
  const base: DadosLancamento | null = editando ?? recorrencia ?? (modo.tipo === "confirmar" ? modo.previsto : modo.tipo === "pendente" ? modo.pendente.dados : null);
  const novo = modo.tipo === "novo" || modo.tipo === "pendente";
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
  const [parcelas, setParcelas] = useState(modo.tipo === "pendente" ? modo.pendente.parcelas : 1);
  const [escopo, setEscopo] = useState<Escopo>("esta");
  const parcelado = Boolean(editando?.compraId); // parcela já lançada: data e cartão não mudam
  const { erro, setErro, ocupado, executar } = useAcao();
  const tipos: [Tipo, Acao][] = [["saida", "Saída"], ["entrada", "Entrada"]];
  if (opcoes.length > 1) tipos.push(["transferencia", "Transferência"]);

  const cartao = tipo === "saida" ? opcoesCartao.find((c) => c.id === contaId) : undefined;
  const mesmaCompra = editando?.fatura && editando.contaId === contaId && editando.data === data;
  const vence = cartao && data
    ? datasDaFatura(mesmaCompra ? editando.fatura! : faturaDaCompra(data, cartao.fechamento), cartao).vence : "";
  const podeParcelar = cartao && novo && !frequencia;
  const quantas = podeParcelar ? parcelas : 1;
  const total = lerValor(valor) ?? 0;
  const divisao = quantas > 1 && total >= quantas ? dividirParcelas(total, quantas) : null;

  function trocarTipo(outro: Tipo) {
    setTipo(outro);
    setCategoriaId("");
    if (outro !== "saida" && cartao) setContaId(ativas[0]?.id ?? ""); // cartão só recebe compras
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
    : { novo: "Novo lançamento", pendente: "Lançamento a enviar", editar: "Editar lançamento", confirmar: "Confirmar previsto", recorrente: "Editar recorrente" }[modo.tipo];

  return (
    <Janela titulo={titulo} aoEnviar={enviar} aoFechar={aoFechar}>
        {parcelado && editando!.parcela! < editando!.parcelas! && (
          <div className="segmentos" role="group" aria-label="O que alterar">
            {([["esta", "Só esta parcela"], ["proximas", "Esta e as próximas"]] as const).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={escopo === v} onClick={() => setEscopo(v)}><Rotulo acao={r} /></button>
            ))}
          </div>
        )}
        {!parcelado && <div className="segmentos" role="group" aria-label="Tipo">
          {tipos.map(([t, rotulo]) => (
            <button key={t} type="button" aria-pressed={tipo === t}
              onClick={() => { if (t !== tipo) trocarTipo(t); }}>
              <Rotulo acao={rotulo} />
            </button>
          ))}
        </div>}

        <label className="campo campo-valor">
          <span>{parcelado ? "Valor da parcela (R$)" : quantas > 1 ? "Valor total (R$)" : "Valor (R$)"}</span>
          <input data-foco inputMode="decimal" autoComplete="off" placeholder="0,00" value={valor}
            onChange={(e) => setValor(e.target.value)} />
        </label>

        {tipo !== "transferencia" && <fieldset className="campo">
          <legend>Categoria</legend>
          <div className="opcoes">
            {categorias.filter((c) => c.tipo === tipo && (!c.arquivada || (base?.tipo === tipo && base.categoriaId === c.id))).map((c) => (
              <label key={c.id} className="opcao">
                <input type="radio" name="categoria" value={c.id} checked={categoriaId === c.id}
                  onChange={() => setCategoriaId(c.id)} />
                <Icone categoria={c} />{c.nome}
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
            <Seletor rotulo={tipo === "transferencia" ? "De" : "Conta"} desabilitado={parcelado} valor={contaId} opcoes={opcoes.map(emLista)}
              grupo={tipo === "saida" ? { titulo: "Cartões de crédito", opcoes: opcoesCartao.map(emLista) } : undefined} aoMudar={setContaId} />
            {tipo === "transferencia" && (
              <Seletor rotulo="Para" valor={contaDestinoId} opcoes={opcoes.filter((c) => c.id !== contaId).map(emLista)} aoMudar={setContaDestinoId} />
            )}
          </div>
        )}

        {podeParcelar && (
          <Seletor rotulo="Parcelas" valor={parcelas} aoMudar={setParcelas}
            opcoes={Array.from({ length: MAX_PARCELAS }, (_, i) => ({ valor: i + 1, rotulo: i ? `${i + 1}x` : "À vista" }))} />
        )}
        {divisao && (
          <p className="form-nota">
            {divisao[0] === divisao[1]
              ? `${quantas} parcelas de ${formatarCentavos(divisao[0]!)}.`
              : `Primeira parcela de ${formatarCentavos(divisao[0]!)} e ${quantas === 2 ? "a segunda" : `as outras ${quantas - 1}`} de ${formatarCentavos(divisao[1]!)}.`}
          </p>
        )}
        {(recorrencia || (modo.tipo === "novo" && !semConexao && quantas === 1)) && (
          <div className={frequencia ? "form-metades" : undefined}>
            <Seletor<Frequencia | ""> rotulo="Repetir" valor={frequencia} aoMudar={setFrequencia}
              opcoes={[
                ...(recorrencia ? [] : [{ valor: "" as const, rotulo: "Não repetir" }]),
                ...(Object.entries(FREQUENCIAS) as [Frequencia, string][]).map(([v, r]) => ({ valor: v, rotulo: r })),
              ]} />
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

        {semConexao && <p className="form-nota">Fica guardado neste aparelho e é enviado quando o computador responder.</p>}

        {erro && <p className="erro" role="alert">{erro}</p>}

        {acoes && (
          <div className="form-extras">
            {acoes.map((a) => (
              <button key={a.rotulo} type="button" className="link" disabled={ocupado} onClick={() => void executar(a.executar)}><Rotulo acao={a.rotulo} /></button>
            ))}
          </div>
        )}
        <div className="form-acoes">
          {(editando || modo.tipo === "pendente") && (
            <button type="button" className="botao-icone perigo" disabled={ocupado} aria-label={!parcelado ? "Excluir lançamento" : escopo === "esta" ? "Excluir só esta parcela" : "Excluir esta e as próximas parcelas"}
              onClick={() => void executar(() => aoExcluir(escopo))}><Trash2 size={18} /></button>
          )}
          <button type="button" className="botao contorno" onClick={aoFechar}><Rotulo acao="Cancelar" /></button>
          <button type="submit" className="botao" disabled={ocupado}><Rotulo acao={modo.tipo === "confirmar" ? "Confirmar" : "Salvar"} /></button>
        </div>
    </Janela>
  );
}
