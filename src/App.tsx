import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Database, Moon, Plus, Repeat, Scale, Search, Sun, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "./api.ts";
import { FormCartao } from "./FormCartao.tsx";
import { FormConta } from "./FormConta.tsx";
import { FormLancamento } from "./FormLancamento.tsx";
import type { Modo, Opcoes } from "./FormLancamento.tsx";
import { JanelaDados } from "./JanelaDados.tsx";
import { JanelaFatura } from "./JanelaFatura.tsx";
import { JanelaRecorrentes } from "./JanelaRecorrentes.tsx";
import { restante } from "../shared/cartao.ts";
import { dataLocal, diaMes, nomeDoMes, rotuloDoDia, somarMeses } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import type { Cartao, Categoria, Conta, DadosConta, DadosLancamento, Escopo, Lancamento, Mes, Previsto, Tipo } from "../shared/tipos.ts";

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

/** Lembra a conta do último lançamento neste aparelho */
const ultimaConta = {
  ler: () => { try { return localStorage.getItem("simplefi-conta"); } catch { return null; } },
  guardar: (id: string) => { try { localStorage.setItem("simplefi-conta", id); } catch { /* sem armazenamento */ } },
};

function CartaoResumo({ cartao, hoje, aoAbrir }: { cartao: Cartao; hoje: string; aoAbrir: (mes: string) => void }) {
  // A fatura fechada e não paga mais antiga vem antes da aberta
  const f = cartao.faturas.find((x) => x.status === "fechada") ?? cartao.faturas.find((x) => x.status === "aberta")!;
  const vencida = f.status === "fechada" && f.vence < hoje;
  return (
    <button className="conta" title="Ver fatura" onClick={() => aoAbrir(f.mes)}>
      <span>{cartao.nome}</span>
      <b>{formatarCentavos(restante(f))}</b>
      <small className={vencida ? "vencida" : undefined}>
        {f.status === "aberta" ? `Fatura aberta, fecha ${diaMes(f.fecha)}` : `Fatura fechada, ${vencida ? "venceu" : "vence"} ${diaMes(f.vence)}`}
      </small>
      <small>Disponível: {formatarCentavos(cartao.disponivel)}</small>
    </button>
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
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [form, setForm] = useState<Modo | null>(null);
  const [recorrentesAbertos, setRecorrentesAbertos] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [formConta, setFormConta] = useState<{ editando: Conta | null } | null>(null);
  const [formCartao, setFormCartao] = useState<{ editando: Cartao | null } | null>(null);
  const [fatura, setFatura] = useState<{ cartaoId: string; mes: string } | null>(null);
  const [dadosAbertos, setDadosAbertos] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => Promise<string> } | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<"todos" | Tipo>("todos");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [tema, setTema] = useState(document.documentElement.dataset.tema ?? "claro");
  const pedido = useRef(0);

  const carregar = useCallback(async (qual: string) => {
    const n = ++pedido.current; // descarta resposta de um mês que já não está na tela
    try {
      const [novo, cts, crt] = await Promise.all([api.mes(qual), api.contas(), api.cartoes()]);
      if (n === pedido.current) { setDados(novo); setContas(cts); setCartoes(crt); setErro(""); }
    } catch (e) {
      if (n === pedido.current) setErro((e as Error).message);
    }
  }, []);

  const iniciar = useCallback(async () => {
    try {
      setCategorias(await api.categorias());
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

  async function salvar(d: DadosLancamento, { parcelas, escopo, repeticao }: Opcoes) {
    if (!form) return;
    if (form.tipo === "confirmar") return confirmar(form.previsto, d);
    if (form.tipo === "recorrente") {
      await api.editarRecorrente(form.recorrencia.id, { ...d, ...repeticao! });
      return concluir("Recorrente atualizado");
    }
    let texto: string;
    if (form.tipo === "editar") {
      await api.editar(form.lancamento.id, d, escopo);
      texto = !form.lancamento.compraId ? "Lançamento atualizado" : escopo === "esta" ? "Parcela atualizada" : "Parcelas atualizadas";
    } else {
      if (repeticao) await api.criarRecorrente({ ...d, ...repeticao });
      else await api.criar(d, parcelas);
      if (d.tipo !== "transferencia") ultimaConta.guardar(d.contaId);
      texto = repeticao ? "Repetição criada" : parcelas > 1 ? `Compra lançada em ${parcelas} parcelas` : "Lançamento salvo";
    }
    setForm(null);
    setAviso({ texto });
    await irPara(d);
  }

  /** Mostra o mês em que o lançamento ficou. */
  async function irPara(d: DadosLancamento) {
    const destino = d.data.slice(0, 7);
    if (destino === mes) await carregar(mes);
    else mudarMes(destino);
  }

  async function concluir(texto: string, desfazer?: () => Promise<string>) {
    setForm(null);
    setAviso({ texto, desfazer });
    await carregar(mes);
  }

  async function confirmar(p: Previsto, d: DadosLancamento) {
    const l = await api.confirmarPrevisto(p.recorrenciaId, p.data, d);
    setForm(null);
    setAviso({ texto: "Lançamento confirmado", desfazer: async () => { await api.excluir(l.id); return "Voltou a ser previsto"; } });
    await irPara(d);
  }

  /** Um toque: usa o valor e a data previstos. */
  async function confirmarDireto(p: Previsto) {
    setConfirmando(true);
    try {
      await api.confirmarPrevisto(p.recorrenciaId, p.data, p)
        .then((l) => concluir("Lançamento confirmado", async () => { await api.excluir(l.id); return "Voltou a ser previsto"; }));
    } catch (e) {
      setAviso({ texto: (e as Error).message });
      await carregar(mes);
    }
    setConfirmando(false);
  }

  /** Ações extras do formulário, conforme o que está aberto */
  function acoesDoForm() {
    if (form?.tipo === "confirmar") {
      const { recorrenciaId: id, data } = form.previsto;
      return [{
        rotulo: "Pular desta vez",
        executar: async () => {
          await api.pularPrevisto(id, data);
          await concluir("Previsto pulado", async () => { await api.despularPrevisto(id, data); return "Previsto de volta"; });
        },
      }];
    }
    if (form?.tipo === "recorrente") {
      const { id, pausada } = form.recorrencia;
      return [
        pausada
          ? { rotulo: "Retomar", executar: async () => { await api.retomarRecorrente(id); await concluir("Repetição retomada"); } }
          : { rotulo: "Pausar", executar: async () => { await api.pausarRecorrente(id); await concluir("Repetição pausada"); } },
        {
          rotulo: "Encerrar",
          executar: async () => {
            await api.encerrarRecorrente(id);
            await concluir("Repetição encerrada", async () => { await api.restaurarRecorrente(id); return "Repetição de volta"; });
          },
        },
      ];
    }
    return undefined;
  }

  async function excluir(escopo: Escopo) {
    if (form?.tipo !== "editar") return;
    const l = form.lancamento;
    await excluirPorId(l.id, !l.compraId ? "Lançamento excluído" : escopo === "esta" ? "Parcela excluída" : "Parcelas excluídas", escopo);
  }

  async function excluirPorId(id: string, texto: string, escopo: Escopo = "esta") {
    await api.excluir(id, escopo);
    setForm(null);
    setFatura(null);
    setAviso({ texto, desfazer: async () => { await api.restaurar(id); return "Lançamento de volta"; } });
    await carregar(mes);
  }

  /** Pagamento de fatura abre a fatura; o resto abre o formulário. */
  function abrirLancamento(l: Lancamento) {
    if (l.tipo === "transferencia" && l.fatura) setFatura({ cartaoId: l.contaDestinoId, mes: l.fatura });
    else setForm({ tipo: "editar", lancamento: l });
  }

  async function concluirConta(acao: Promise<unknown>, texto: string) {
    await acao;
    setFormConta(null);
    setFormCartao(null);
    setFatura(null);
    setAviso({ texto });
    await carregar(mes);
  }

  async function desfazer(acao: () => Promise<string>) {
    try {
      setAviso({ texto: await acao() });
      await carregar(mes);
    } catch (e) {
      setAviso({ texto: (e as Error).message });
    }
  }

  const porId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const contaPorId = useMemo(() => new Map([...contas, ...cartoes].map((c) => [c.id, c])), [contas, cartoes]);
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
      const transferencia = l.tipo === "transferencia";
      if (filtroCategoria && (transferencia || l.categoriaId !== filtroCategoria)) continue;
      const nomes = [
        l.descricao,
        transferencia ? (l.fatura ? "Pagamento de fatura" : "Transferência") : porId.get(l.categoriaId)?.nome,
        contaPorId.get(l.contaId)?.nome,
        transferencia && contaPorId.get(l.contaDestinoId)?.nome,
      ].filter(Boolean).join(" ");
      if (termo && !semAcento(nomes).includes(termo)) continue;
      grupos.set(l.data, [...(grupos.get(l.data) ?? []), l]);
    }
    return [...grupos];
  }, [lancamentos, busca, filtroTipo, filtroCategoria, porId, contaPorId]);

  const hoje = dataLocal();
  const ativas = contas.filter((c) => !c.arquivada);
  const arquivadas = contas.filter((c) => c.arquivada);
  const cartoesAtivos = cartoes.filter((c) => !c.arquivada);
  const cartoesArquivados = cartoes.filter((c) => c.arquivada);
  const mostrarConta = contas.length + cartoes.length > 1;
  const cartaoAberto = fatura && cartoes.find((c) => c.id === fatura.cartaoId);
  const pronto = categorias.length > 0 && contas.length > 0;
  const maior = gastos[0]?.[1] ?? 1;

  return (
    <>
      <header className="topo">
        <span className="marca">SimpleFi.</span>
        <span className="topo-botoes">
        <button className="botao-icone" onClick={() => setRecorrentesAbertos(true)} aria-label="Recorrentes" title="Recorrentes">
          <Repeat size={18} />
        </button>
        <button className="botao-icone" onClick={() => setDadosAbertos(true)} aria-label="Backup e exportação" title="Backup e exportação">
          <Database size={18} />
        </button>
        <button className="botao-icone" onClick={trocarTema} aria-label={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"}>
          {tema === "escuro" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        </span>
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
            <button className="botao botao-novo" aria-label="Novo lançamento" disabled={!pronto} onClick={() => setForm({ tipo: "novo" })}>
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
              <Indicador rotulo="Saldo hoje" valor={atual.saldo} Icone={Wallet} base={cartoes.length ? "contas, sem os cartões" : "todas as contas"} />
              <Indicador rotulo="Entradas" valor={atual.entradas} Icone={ArrowDownLeft} base={comparar(atual.entradas, atual.anterior.entradas)} />
              <Indicador rotulo="Saídas" valor={atual.saidas} Icone={ArrowUpRight} base={comparar(atual.saidas, atual.anterior.saidas)} />
              <Indicador rotulo="Resultado" valor={atual.entradas - atual.saidas} Icone={Scale} base="entradas menos saídas" />
            </div>

            <section className="cartao contas" aria-labelledby="t-contas">
              <div className="cartao-topo">
                <h2 id="t-contas">Contas</h2>
                <span className="cartao-links">
                  <button className="link" onClick={() => setFormConta({ editando: null })}>Nova conta</button>
                  <button className="link" onClick={() => setFormCartao({ editando: null })}>Novo cartão</button>
                </span>
              </div>
              <ul className="contas-lista">
                {ativas.map((c) => (
                  <li key={c.id}>
                    <button className="conta" title="Editar conta" onClick={() => setFormConta({ editando: c })}>
                      <span>{c.nome}</span><b>{formatarCentavos(c.saldo)}</b>
                    </button>
                  </li>
                ))}
              </ul>
              {arquivadas.length > 0 && (
                <details className="arquivadas">
                  <summary>Arquivadas ({arquivadas.length})</summary>
                  <ul className="contas-lista">
                    {arquivadas.map((c) => (
                      <li key={c.id}>
                        <button className="conta" title="Abrir conta arquivada" onClick={() => setFormConta({ editando: c })}>
                          <span>{c.nome}</span><b>{formatarCentavos(c.saldo)}</b>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            {cartoes.length > 0 && (
              <section className="cartao contas" aria-labelledby="t-cartoes">
                <div className="cartao-topo"><h2 id="t-cartoes">Cartões de crédito</h2></div>
                <ul className="contas-lista">
                  {cartoesAtivos.map((c) => (
                    <li key={c.id}><CartaoResumo cartao={c} hoje={hoje} aoAbrir={(m) => setFatura({ cartaoId: c.id, mes: m })} /></li>
                  ))}
                </ul>
                {cartoesArquivados.length > 0 && (
                  <details className="arquivadas">
                    <summary>Cartões arquivados ({cartoesArquivados.length})</summary>
                    <ul className="contas-lista">
                      {cartoesArquivados.map((c) => (
                        <li key={c.id}><CartaoResumo cartao={c} hoje={hoje} aoAbrir={(m) => setFatura({ cartaoId: c.id, mes: m })} /></li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            )}

            {atual.previstos.length > 0 && (
              <section className="cartao contas" aria-labelledby="t-previstos">
                <div className="cartao-topo">
                  <h2 id="t-previstos">Previstos</h2>
                  <small className="form-nota">Só contam depois de confirmados</small>
                </div>
                <ul>
                  {atual.previstos.map((p) => {
                    const c = p.tipo === "transferencia" ? undefined : porId.get(p.categoriaId);
                    const nome = p.descricao || (c?.nome ?? "Transferência");
                    return (
                      <li key={`${p.recorrenciaId} ${p.data}`} className="previsto">
                        <button className="lancamento" title="Ajustar ou pular" disabled={!pronto} onClick={() => setForm({ tipo: "confirmar", previsto: p })}>
                          <i style={{ background: c?.cor ?? "var(--suave)" }} />
                          <span className="lancamento-texto">
                            <b>{nome}</b>
                            <small>
                              {p.data < hoje && <span className="atrasado">Atrasado, </span>}
                              {p.data === hoje ? "Hoje" : diaMes(p.data)}{mostrarConta && ` · ${contaPorId.get(p.contaId)?.nome}`}
                            </small>
                          </span>
                          <span className={`lancamento-valor ${p.tipo}`}>
                            {p.tipo === "transferencia" ? "" : p.tipo === "entrada" ? "+ " : "− "}{formatarCentavos(p.valor)}
                          </span>
                        </button>
                        <button className="botao-icone" disabled={confirmando} title="Confirmar" aria-label={`Confirmar ${nome} de ${diaMes(p.data)}`}
                          onClick={() => void confirmarDireto(p)}><Check size={18} /></button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <div className="colunas">
              <section className="cartao" aria-labelledby="t-lista">
                <div className="cartao-topo">
                  <h2 id="t-lista">Lançamentos</h2>
                  <label className="busca"><Search size={16} aria-hidden="true" />
                    <input type="search" placeholder="Buscar" aria-label="Buscar lançamento" value={busca} onChange={(e) => setBusca(e.target.value)} />
                  </label>
                </div>
                <div className="segmentos" role="group" aria-label="Filtrar por tipo">
                  {([["todos", "Todos"], ["entrada", "Entradas"], ["saida", "Saídas"], ["transferencia", "Transferências"]] as const).map(([v, r]) => (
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
                        const transferencia = l.tipo === "transferencia";
                        const c = transferencia ? undefined : porId.get(l.categoriaId);
                        const titulo = transferencia ? (l.fatura ? "Pagamento de fatura" : "Transferência") : c?.nome;
                        const conta = contaPorId.get(l.contaId)?.nome;
                        return (
                          <li key={l.id}>
                            <button className="lancamento" disabled={!pronto} onClick={() => abrirLancamento(l)}>
                              <i style={{ background: c?.cor ?? "var(--suave)" }} />
                              <span className="lancamento-texto">
                                <b>{l.descricao || titulo}{l.parcela && <em className="parcela">{l.parcela}/{l.parcelas}</em>}</b>
                                {(l.descricao || mostrarConta) && (
                                  <small>
                                    {l.descricao && titulo}
                                    {l.descricao && mostrarConta && " · "}
                                    {mostrarConta && conta}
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
        <FormLancamento categorias={categorias} contas={contas} cartoes={cartoes} modo={form} acoes={acoesDoForm()}
          ultimaConta={ultimaConta.ler()}
          dataInicial={mes === hoje.slice(0, 7) ? hoje : `${mes}-01`}
          aoSalvar={salvar} aoExcluir={excluir} aoFechar={() => setForm(null)} />
      )}

      {recorrentesAbertos && (
        <JanelaRecorrentes categorias={porId} aoFechar={() => setRecorrentesAbertos(false)}
          aoAbrir={(r) => { setRecorrentesAbertos(false); setForm({ tipo: "recorrente", recorrencia: r }); }} />
      )}

      {dadosAbertos && (
        <JanelaDados mes={mes} aoFechar={() => setDadosAbertos(false)}
          aoRestaurar={async (arquivo) => {
            await api.restaurarBackup(arquivo);
            setDadosAbertos(false);
            setAviso({ texto: "Dados restaurados" });
            setFiltroCategoria("");
            await Promise.all([iniciar(), carregar(mes)]);
          }} />
      )}

      {fatura && cartaoAberto && (
        <JanelaFatura key={`${fatura.cartaoId} ${fatura.mes}`} cartao={cartaoAberto} mes={fatura.mes} contas={ativas} categorias={porId}
          aoMudarMes={(m) => setFatura({ ...fatura, mes: m })}
          aoPagar={(d) => concluirConta(api.pagarFatura(cartaoAberto.id, fatura.mes, d), "Pagamento registrado")}
          aoExcluirPagamento={(id) => excluirPorId(id, "Pagamento excluído")}
          aoAbrirCompra={(l) => { setFatura(null); setForm({ tipo: "editar", lancamento: l }); }}
          aoEditarCartao={() => { setFatura(null); setFormCartao({ editando: cartaoAberto }); }}
          aoFechar={() => setFatura(null)} />
      )}

      {formCartao && (
        <FormCartao key={formCartao.editando?.id ?? "novo"} editando={formCartao.editando} aoFechar={() => setFormCartao(null)}
          aoSalvar={(d) => formCartao.editando
            ? concluirConta(api.editarCartao(formCartao.editando.id, d), "Cartão atualizado")
            : concluirConta(api.criarCartao(d), "Cartão criado")}
          aoArquivar={() => concluirConta(api.arquivarConta(formCartao.editando!.id), "Cartão arquivado")}
          aoReativar={() => concluirConta(api.reativarConta(formCartao.editando!.id), "Cartão reativado")} />
      )}

      {formConta && (
        <FormConta key={formConta.editando?.id ?? "nova"} editando={formConta.editando} aoFechar={() => setFormConta(null)}
          aoSalvar={(d: DadosConta) => formConta.editando
            ? concluirConta(api.editarConta(formConta.editando.id, d), "Conta atualizada")
            : concluirConta(api.criarConta(d), "Conta criada")}
          aoArquivar={() => concluirConta(api.arquivarConta(formConta.editando!.id), "Conta arquivada")}
          aoReativar={() => concluirConta(api.reativarConta(formConta.editando!.id), "Conta reativada")} />
      )}
    </>
  );
}
