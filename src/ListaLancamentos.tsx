import { memo, useMemo, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { Icone } from "./Icone.tsx";
import { deslizar } from "./movimento.ts";
import { Rotulo } from "./Rotulo.tsx";
import { Seletor } from "./Seletor.tsx";
import { rotuloDoDia } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import { semAcento } from "../shared/extrato.ts";
import type { Cartao, Categoria, Conta, Lancamento, Tipo } from "../shared/tipos.ts";

const PRIMEIROS = 10, PASSO = 20;

interface Props {
  mes: string;
  hoje: string;
  lancamentos: Lancamento[];
  categorias: Categoria[];
  contas: Conta[];
  cartoes: Cartao[];
  categoria: string;
  aoFiltrarCategoria: (id: string) => void;
  aoAbrir: (l: Lancamento) => void;
}

const emLista = (c: { id: string; nome: string }) => ({ valor: c.id, rotulo: c.nome });

/** Movimentações do mês. Fica à parte (memo) para abrir uma janela não redesenhar a lista inteira. */
export const ListaLancamentos = memo(function ListaLancamentos({ mes, hoje, lancamentos, categorias, contas, cartoes, categoria, aoFiltrarCategoria, aoAbrir }: Props) {
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"todos" | Tipo>("todos");
  const [conta, setConta] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const porId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const contaPorId = useMemo(() => new Map([...contas, ...cartoes].map((c) => [c.id, c])), [contas, cartoes]);

  const achados = useMemo(() => {
    const termo = semAcento(busca.trim());
    return lancamentos.filter((l) => {
      const transferencia = l.tipo === "transferencia";
      if (tipo !== "todos" && l.tipo !== tipo) return false;
      if (categoria && (transferencia || l.categoriaId !== categoria)) return false;
      if (conta && l.contaId !== conta && !(transferencia && l.contaDestinoId === conta)) return false;
      if (!termo) return true;
      return semAcento([
        l.descricao,
        transferencia ? (l.fatura ? "Pagamento de fatura" : "Transferência") : porId.get(l.categoriaId)?.nome,
        contaPorId.get(l.contaId)?.nome,
        transferencia && contaPorId.get(l.contaDestinoId)?.nome,
      ].filter(Boolean).join(" ")).includes(termo);
    });
  }, [lancamentos, busca, tipo, categoria, conta, porId, contaPorId]);

  // Mudar o mês ou um filtro volta para os mais recentes
  const chave = [mes, busca, tipo, categoria, conta].join("|");
  const [mais, setMais] = useState({ chave, n: PRIMEIROS });
  const quantos = mais.chave === chave ? mais.n : PRIMEIROS;
  const faltam = achados.length - quantos;

  const dias = useMemo(() => {
    const grupos = new Map<string, Lancamento[]>();
    for (const l of achados.slice(0, quantos)) {
      const doDia = grupos.get(l.data);
      if (doDia) doDia.push(l); else grupos.set(l.data, [l]);
    }
    return [...grupos];
  }, [achados, quantos]);

  const mostrarConta = contaPorId.size > 1;
  const ativos = (conta ? 1 : 0) + (categoria ? 1 : 0);
  // Um item que não existe mais neste mês (de uma conta apagada, por exemplo) não trava o filtro
  const usadas = new Set(lancamentos.flatMap((l) => l.tipo === "transferencia" ? [] : [l.categoriaId]));

  return (
    <section className="cartao" aria-labelledby="t-lista">
      <div className="cartao-topo">
        <h2 id="t-lista">Lançamentos</h2>
        <div className="lista-ferramentas">
          <label className="busca"><Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Buscar" aria-label="Buscar lançamento" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <button type="button" className="botao contorno botao-filtrar" aria-expanded={filtrosAbertos} aria-controls="filtros-lista"
            onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
            <Rotulo acao="Filtrar" />{ativos > 0 && <span className="contagem">{ativos}<span className="so-leitor"> {ativos === 1 ? "filtro ativo" : "filtros ativos"}</span></span>}
          </button>
        </div>
      </div>
      <div id="filtros-lista" className="filtros" hidden={!filtrosAbertos}>
        <div className="form-metades">
          <Seletor rotulo="Conta ou cartão" valor={conta} aoMudar={setConta} opcoes={[{ valor: "", rotulo: "Todos" }, ...contas.map(emLista)]}
            grupo={{ titulo: "Cartões de crédito", opcoes: cartoes.map(emLista) }} />
          <Seletor rotulo="Categoria" valor={categoria} aoMudar={aoFiltrarCategoria}
            opcoes={[{ valor: "", rotulo: "Todas" }, ...categorias.filter((c) => c.id === categoria || !c.arquivada || usadas.has(c.id)).map(emLista)]} />
        </div>
        {ativos > 0 && <button type="button" className="link" onClick={() => { setConta(""); aoFiltrarCategoria(""); }}><Rotulo acao="Limpar filtros" /></button>}
      </div>
      <div className="segmentos filtro" role="group" aria-label="Filtrar por tipo">
        {([["todos", "Todos"], ["entrada", "Entradas"], ["saida", "Saídas"], ["transferencia", "Transferências"]] as const).map(([v, r]) => (
          <button key={v} type="button" aria-pressed={tipo === v} onClick={() => setTipo(v)}><Rotulo acao={r} /></button>
        ))}
      </div>
      {dias.length === 0 && (
        <p className="vazio">{lancamentos.length ? "Nada encontrado com esses filtros." : "Nenhum lançamento neste mês."}</p>
      )}
      <div key={mes} className="dias" ref={deslizar}>
        {dias.map(([dia, itens]) => (
          <div key={dia} className="dia">
            <h3>{rotuloDoDia(dia, hoje)}</h3>
            <ul ref={deslizar}>
              {itens.map((l) => {
                const transferencia = l.tipo === "transferencia";
                const c = transferencia ? undefined : porId.get(l.categoriaId);
                const titulo = transferencia ? (l.fatura ? "Pagamento de fatura" : "Transferência") : c?.nome;
                return (
                  <li key={l.id}>
                    <button type="button" className="lancamento" disabled={!categorias.length} onClick={() => aoAbrir(l)}>
                      <Icone categoria={c} />
                      <span className="lancamento-texto">
                        <b>{l.descricao || titulo}{l.parcela && <em className="parcela">{l.parcela}/{l.parcelas}</em>}</b>
                        {(l.descricao || mostrarConta) && (
                          <small>
                            {l.descricao && titulo}
                            {l.descricao && mostrarConta && " · "}
                            {mostrarConta && contaPorId.get(l.contaId)?.nome}
                            {transferencia && <> <ArrowRight size={11} aria-label="para" /> {contaPorId.get(l.contaDestinoId)?.nome}</>}
                          </small>
                        )}
                      </span>
                      <span className={`lancamento-valor ${l.tipo}`}>
                        {transferencia ? "" : l.tipo === "entrada" ? "+ " : "− "}{formatarCentavos(l.valor)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {(faltam > 0 || quantos > PRIMEIROS) && (
        <div className="lista-mais">
          {faltam > 0 && <button type="button" className="botao contorno" onClick={() => setMais({ chave, n: quantos + PASSO })}><Rotulo acao="Mostrar mais">Mostrar mais ({faltam})</Rotulo></button>}
          {quantos > PRIMEIROS && <button type="button" className="botao contorno" onClick={() => setMais({ chave, n: PRIMEIROS })}><Rotulo acao="Mostrar menos" /></button>}
        </div>
      )}
    </section>
  );
});
