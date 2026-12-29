import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Moon, Plus, Scale, Search, Sun, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "./api.ts";
import { FormLancamento } from "./FormLancamento.tsx";
import { dataLocal, nomeDoMes, rotuloDoDia, somarMeses } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import type { Categoria, Conta, DadosLancamento, Lancamento, Mes } from "../shared/tipos.ts";

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Indicador({ rotulo, valor, Icone, base }: { rotulo: string; valor: number; Icone: LucideIcon; base: string }) {
  return (
    <section className="cartao indicador" aria-label={rotulo}>
      <h2><span className="indicador-icone"><Icone size={15} /></span>{rotulo}</h2>
      <strong>{formatarCentavos(valor)}</strong>
      <small>{base}</small>
    </section>
  );
}

function comparar(atual: number, antes: number): string {
  if (antes === 0) return "sem dados no mês anterior";
  const p = Math.round(((atual - antes) / antes) * 100);
  if (p === 0) return "igual ao mês anterior";
  return `${Math.abs(p)}% ${p > 0 ? "a mais" : "a menos"} que no mês anterior`;
}

export function App() {
  const [mes, setMes] = useState(() => dataLocal().slice(0, 7));
  const [dados, setDados] = useState<Mes | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [contas, setContas] = useState<Conta[]>([]);
  const [form, setForm] = useState<{ editando: Lancamento | null } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: string } | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<"todos" | "entrada" | "saida">("todos");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [tema, setTema] = useState(document.documentElement.dataset.tema ?? "claro");
  const pedido = useRef(0);

  const carregar = useCallback(async (qual: string) => {
    const n = ++pedido.current; // descarta resposta de um mês que já não está na tela
    try {
      const novo = await api.mes(qual);
      if (n === pedido.current) { setDados(novo); setErro(""); }
    } catch (e) {
      if (n === pedido.current) setErro((e as Error).message);
    }
  }, []);

  const iniciar = useCallback(async () => {
    try {
      const [cats, cts] = await Promise.all([api.categorias(), api.contas()]);
      setCategorias(cats);
      setContas(cts);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);

  useEffect(() => { void iniciar(); }, [iniciar]);
  useEffect(() => { void carregar(mes); }, [carregar, mes]);

  // Ao voltar para o app (celular), mostra o que foi lançado em outro aparelho
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregar(mes); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [carregar, mes]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.desfazer ? 8000 : 3000);
    return () => clearTimeout(t);
  }, [aviso]);

  function trocarTema() {
    const novo = tema === "escuro" ? "claro" : "escuro";
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem("simplefi-tema", novo); } catch { /* sem armazenamento: vale só agora */ }
    setTema(novo);
  }

  function mudarMes(novo: string) {
    setMes(novo);
    setFiltroCategoria("");
  }

  async function salvar(d: DadosLancamento) {
    if (form?.editando) await api.editar(form.editando.id, d);
    else await api.criar(d);
    setForm(null);
    setAviso({ texto: form?.editando ? "Lançamento atualizado" : "Lançamento salvo" });
    const destino = d.data.slice(0, 7);
    if (destino === mes) await carregar(mes);
    else mudarMes(destino);
  }

  async function excluir() {
    const id = form!.editando!.id;
    await api.excluir(id);
    setForm(null);
    setAviso({ texto: "Lançamento excluído", desfazer: id });
    await carregar(mes);
  }

  async function desfazer(id: string) {
    try {
      await api.restaurar(id);
      setAviso({ texto: "Lançamento de volta" });
      await carregar(mes);
    } catch (e) {
      setAviso({ texto: (e as Error).message });
    }
  }

  const porId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const atual = dados?.mes === mes ? dados : null;
  const lancamentos = useMemo(() => atual?.lancamentos ?? [], [atual]);

  const gastos = useMemo(() => {
    const soma = new Map<string, number>();
    for (const l of lancamentos) if (l.tipo === "saida") soma.set(l.categoriaId, (soma.get(l.categoriaId) ?? 0) + l.valor);
    return [...soma].sort((a, b) => b[1] - a[1]);
  }, [lancamentos]);

  const dias = useMemo(() => {
    const termo = semAcento(busca.trim());
    const grupos = new Map<string, Lancamento[]>();
    for (const l of lancamentos) {
      if (filtroTipo !== "todos" && l.tipo !== filtroTipo) continue;
      if (filtroCategoria && l.categoriaId !== filtroCategoria) continue;
      if (termo && !semAcento(`${l.descricao} ${porId.get(l.categoriaId)?.nome ?? ""}`).includes(termo)) continue;
      grupos.set(l.data, [...(grupos.get(l.data) ?? []), l]);
    }
    return [...grupos];
  }, [lancamentos, busca, filtroTipo, filtroCategoria, porId]);

  const hoje = dataLocal();
  const pronto = categorias.length > 0 && contas.length > 0;
  const maior = gastos[0]?.[1] ?? 1;

  return (
    <>
      <header className="topo">
        <span className="marca">SimpleFi.</span>
        <button className="botao-icone" onClick={trocarTema} aria-label={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"}>
          {tema === "escuro" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </header>

      <main>
        <div className="cabecalho">
          <div>
            <div className="bolinhas" aria-hidden="true"><i /><i /><i /></div>
            <h1>{nomeDoMes(mes)}.</h1>
          </div>
          <div className="cabecalho-acoes">
            <nav className="meses" aria-label="Trocar mês">
              <button onClick={() => mudarMes(somarMeses(mes, -1))} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
              <button onClick={() => mudarMes(hoje.slice(0, 7))} disabled={mes === hoje.slice(0, 7)}>Este mês</button>
              <button onClick={() => mudarMes(somarMeses(mes, 1))} aria-label="Próximo mês"><ChevronRight size={18} /></button>
            </nav>
            <button className="botao botao-novo" aria-label="Novo lançamento" disabled={!pronto} onClick={() => setForm({ editando: null })}>
              <Plus size={20} /><span>Novo lançamento</span>
            </button>
          </div>
        </div>

        {erro && (
          <p className="erro" role="alert">{erro}{" "}
            <button className="link" onClick={() => { void iniciar(); void carregar(mes); }}>Tentar de novo</button>
          </p>
        )}

        {atual && (
          <>
            <div className="indicadores">
              <Indicador rotulo="Saldo hoje" valor={atual.saldo} Icone={Wallet} base="todas as contas" />
              <Indicador rotulo="Entradas" valor={atual.entradas} Icone={ArrowDownLeft} base={comparar(atual.entradas, atual.anterior.entradas)} />
              <Indicador rotulo="Saídas" valor={atual.saidas} Icone={ArrowUpRight} base={comparar(atual.saidas, atual.anterior.saidas)} />
              <Indicador rotulo="Resultado" valor={atual.entradas - atual.saidas} Icone={Scale} base="entradas menos saídas" />
            </div>

            <div className="colunas">
              <section className="cartao" aria-labelledby="t-lista">
                <div className="cartao-topo">
                  <h2 id="t-lista">Lançamentos</h2>
                  <label className="busca"><Search size={16} aria-hidden="true" />
                    <input type="search" placeholder="Buscar" aria-label="Buscar lançamento" value={busca} onChange={(e) => setBusca(e.target.value)} />
                  </label>
                </div>
                <div className="segmentos" role="group" aria-label="Filtrar por tipo">
                  {([["todos", "Todos"], ["entrada", "Entradas"], ["saida", "Saídas"]] as const).map(([v, r]) => (
                    <button key={v} aria-pressed={filtroTipo === v} onClick={() => setFiltroTipo(v)}>{r}</button>
                  ))}
                </div>
                {dias.length === 0 && (
                  <p className="vazio">{lancamentos.length ? "Nada encontrado com esses filtros." : "Nenhum lançamento neste mês."}</p>
                )}
                {dias.map(([dia, itens]) => (
                  <div key={dia} className="dia">
                    <h3>{rotuloDoDia(dia, hoje)}</h3>
                    <ul>
                      {itens.map((l) => {
                        const c = porId.get(l.categoriaId);
                        return (
                          <li key={l.id}>
                            <button className="lancamento" disabled={!pronto} onClick={() => setForm({ editando: l })}>
                              <i style={{ background: c?.cor }} />
                              <span className="lancamento-texto">
                                <b>{l.descricao || c?.nome}</b>
                                {l.descricao && <small>{c?.nome}</small>}
                              </span>
                              <span className={`lancamento-valor ${l.tipo}`}>
                                {l.tipo === "entrada" ? "+" : "−"} {formatarCentavos(l.valor)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </section>

              <section className="cartao" aria-labelledby="t-cat">
                <div className="cartao-topo">
                  <h2 id="t-cat">Saídas por categoria</h2>
                  {filtroCategoria && <button className="link" onClick={() => setFiltroCategoria("")}>Limpar filtro</button>}
                </div>
                {gastos.length === 0 && <p className="vazio">Sem saídas neste mês.</p>}
                <ul className="gastos">
                  {gastos.map(([id, total]) => (
                    <li key={id}>
                      <button aria-pressed={filtroCategoria === id} title="Filtrar a lista"
                        onClick={() => setFiltroCategoria(filtroCategoria === id ? "" : id)}>
                        <span className="gasto-nome"><i style={{ background: porId.get(id)?.cor }} />{porId.get(id)?.nome}</span>
                        <b>{formatarCentavos(total)}</b>
                        <span className="barra"><i style={{ width: `${(total / maior) * 100}%`, background: porId.get(id)?.cor }} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </>
        )}
      </main>

      <div className="aviso-area" role="status">
        {aviso && (
          <div className="aviso">{aviso.texto}
            {aviso.desfazer && <button onClick={() => void desfazer(aviso.desfazer!)}>Desfazer</button>}
          </div>
        )}
      </div>

      {form && (
        <FormLancamento key={form.editando?.id ?? "novo"} categorias={categorias} contas={contas} editando={form.editando}
          dataInicial={mes === hoje.slice(0, 7) ? hoje : `${mes}-01`}
          aoSalvar={salvar} aoExcluir={excluir} aoFechar={() => setForm(null)} />
      )}
    </>
  );
}
