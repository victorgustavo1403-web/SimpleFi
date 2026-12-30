import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { deslizar } from "./movimento.ts";
import { Rotulo } from "./Rotulo.tsx";
import { api } from "./api.ts";
import { Icone } from "./Icone.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { Seletor } from "./Seletor.tsx";
import { restante } from "../shared/cartao.ts";
import { dataLocal, diaMes, nomeDoMes } from "../shared/datas.ts";
import { centavosParaCampo, formatarCentavos, lerValor } from "../shared/dinheiro.ts";
import { esquemaPagamento } from "../shared/tipos.ts";
import type { Cartao, Categoria, Conta, DadosPagamento, Fatura, FaturaDetalhada, Lancamento } from "../shared/tipos.ts";

interface Props {
  cartao: Cartao;
  mes: string;
  /** Contas ativas, que podem pagar */
  contas: Conta[];
  categorias: Map<string, Categoria>;
  aoMudarMes: (mes: string) => void;
  aoPagar: (d: DadosPagamento) => Promise<void>;
  aoExcluirPagamento: (id: string) => Promise<void>;
  aoAbrirCompra: (l: Lancamento) => void;
  aoEditarCartao: () => void;
  aoFechar: () => void;
}

function situacao(f: Fatura, hoje: string): string {
  if (f.status === "paga") return "Fatura paga";
  if (f.status === "fechada") return `Fatura fechada, ${f.vence < hoje ? "venceu" : "vence"} em ${diaMes(f.vence)}`;
  return `Fatura ${f.status}, fecha em ${diaMes(f.fecha)} e vence em ${diaMes(f.vence)}`;
}

export function JanelaFatura({
  cartao, mes, contas, categorias, aoMudarMes, aoPagar, aoExcluirPagamento, aoAbrirCompra, aoEditarCartao, aoFechar,
}: Props) {
  const hoje = dataLocal();
  const [fatura, setFatura] = useState<FaturaDetalhada | null>(null);
  /** Mês da fatura que se quer pagar antes de fechar */
  const [antecipar, setAntecipar] = useState("");
  const [valor, setValor] = useState("");
  const [contaId, setContaId] = useState(contas[0]?.id ?? "");
  const [data, setData] = useState(hoje);
  const { erro, setErro, ocupado, executar } = useAcao();

  useEffect(() => {
    let atual = true;
    api.fatura(cartao.id, mes)
      .then((f) => { if (atual) { setErro(""); setFatura(f); setValor(centavosParaCampo(restante(f))); } })
      .catch((e: Error) => { if (atual) setErro(e.message); });
    return () => { atual = false; };
  }, [cartao.id, mes, setErro]);

  const posicao = cartao.faturas.findIndex((f) => f.mes === mes);
  const anterior = cartao.faturas[posicao - 1];
  const proxima = cartao.faturas[posicao + 1];
  const falta = fatura ? restante(fatura) : 0;
  // Ao trocar de mês, a fatura antiga continua na tela, sem aceitar cliques, até a nova chegar
  const certa = fatura?.mes === mes;
  const pagando = certa && falta > 0 && (fatura?.status === "fechada" || antecipar === mes);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || !pagando) return;
    const centavos = lerValor(valor);
    if (centavos === null) return setErro("Informe um valor, como 45,90");
    const r = esquemaPagamento.safeParse({ valor: centavos, contaId, data });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(() => aoPagar(r.data));
  }

  return (
    <Janela titulo={cartao.nome} aoEnviar={enviar} aoFechar={aoFechar}>
      <div className="fatura-topo">
        <button type="button" className="botao-icone" aria-label="Fatura anterior" disabled={!anterior}
          onClick={() => anterior && aoMudarMes(anterior.mes)}><ChevronLeft size={18} /></button>
        <h3 key={fatura?.mes}>{fatura ? nomeDoMes(fatura.vence.slice(0, 7)) : "Carregando"}</h3>
        <button type="button" className="botao-icone" aria-label="Próxima fatura" disabled={!proxima}
          onClick={() => proxima && aoMudarMes(proxima.mes)}><ChevronRight size={18} /></button>
      </div>

      {fatura && (
        <div key={fatura.mes} className="form fatura" style={{ padding: 0 }} inert={!certa}>
          <div className="fatura-valor">
            <small>{situacao(fatura, hoje)}</small>
            <strong>{formatarCentavos(fatura.total)}</strong>
            {fatura.pago > 0 && fatura.status !== "paga" && (
              <small>Pago {formatarCentavos(fatura.pago)}, falta {formatarCentavos(falta)}</small>
            )}
            <small>Limite disponível: {formatarCentavos(cartao.disponivel)} de {formatarCentavos(cartao.limite)}</small>
          </div>

          {certa && falta > 0 && !pagando && (
            <button type="button" className="link" onClick={() => setAntecipar(mes)}><Rotulo acao="Antecipar pagamento" /></button>
          )}
          {pagando && (
            <div className="fatura-pagar" role="group" aria-label="Pagar fatura">
              <Seletor rotulo="Pagar com" valor={contaId} opcoes={contas.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={setContaId} />
              <div className="form-metades">
                <label className="campo">
                  <span>Valor (R$)</span>
                  <input inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} />
                </label>
                <label className="campo">
                  <span>Data</span>
                  <input type="date" max={hoje} value={data} onChange={(e) => setData(e.target.value)} />
                </label>
              </div>
              <button type="submit" className="botao" disabled={ocupado}><Rotulo acao="Pagar fatura" /></button>
            </div>
          )}

          <div>
            <h4>Compras</h4>
            {fatura.compras.length === 0 && <p className="form-nota">Nenhuma compra nesta fatura.</p>}
            <ul ref={deslizar}>
              {fatura.compras.map((l) => {
                const c = l.tipo === "transferencia" ? undefined : categorias.get(l.categoriaId);
                return (
                  <li key={l.id}>
                    <button type="button" className="lancamento" onClick={() => aoAbrirCompra(l)}>
                      <Icone categoria={c} />
                      <span className="lancamento-texto"><b>{l.descricao || c?.nome}{l.parcela && <em className="parcela">{l.parcela}/{l.parcelas}</em>}</b><small>{diaMes(l.data)}{l.descricao && ` · ${c?.nome}`}</small></span>
                      <span className="lancamento-valor">{formatarCentavos(l.valor)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {fatura.pagamentos.length > 0 && (
            <div>
              <h4>Pagamentos</h4>
              <ul ref={deslizar}>
                {fatura.pagamentos.map((l) => (
                  <li key={l.id} className="fatura-pagamento">
                    <span>{diaMes(l.data)}</span>
                    <b>{formatarCentavos(l.valor)}</b>
                    <button type="button" className="botao-icone perigo" disabled={ocupado} aria-label={`Excluir pagamento de ${formatarCentavos(l.valor)}`}
                      onClick={() => void executar(() => aoExcluirPagamento(l.id))}><Trash2 size={16} /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="form-acoes">
        <button type="button" className="botao contorno" onClick={aoEditarCartao}><Rotulo acao="Editar cartão" /></button>
      </div>
    </Janela>
  );
}
