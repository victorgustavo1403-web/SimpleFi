import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChartColumn, Check, ChevronLeft, ChevronRight, Database, Moon, Plus, Repeat, Scale, Sun, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { flushSync } from "react-dom";
import { deslizar, despedir, dissolver } from "./movimento.ts";
import { api, FalhaDeRede } from "./api.ts";
import { enviarFila, fila, listas, usePendentes } from "./fila.ts";
import { Escultura, iluminar, Lupa } from "./Cenario.tsx";
import { FormCartao } from "./FormCartao.tsx";
import { FormConta } from "./FormConta.tsx";
import { FormLancamento } from "./FormLancamento.tsx";
import type { Modo, Opcoes } from "./FormLancamento.tsx";
import { Icone, pintar } from "./Icone.tsx";
import { Rotulo } from "./Rotulo.tsx";
import type { Acao } from "./Rotulo.tsx";
import { JanelaCategorias } from "./JanelaCategorias.tsx";
import { JanelaDados } from "./JanelaDados.tsx";
import { JanelaFatura } from "./JanelaFatura.tsx";
import { JanelaGraficos } from "./JanelaGraficos.tsx";
import { JanelaImportar } from "./JanelaImportar.tsx";
import { ListaLancamentos } from "./ListaLancamentos.tsx";
import { Pendentes } from "./Pendentes.tsx";
import { JanelaRecorrentes } from "./JanelaRecorrentes.tsx";
import { Logo, Nome } from "./Logo.tsx";
import { restante } from "../shared/cartao.ts";
import { dataLocal, diaMes, nomeDoMes, somarMeses } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import type { Cartao, Categoria, Conta, DadosConta, DadosLancamento, Escopo, Lancamento, Mes, Previsto } from "../shared/tipos.ts";

/** A partir de quanto do limite o app avisa */
const PERTO = 0.8;

/** Com `sinal`, o valor ganha um + verde ou um − laranja na frente. */
function Indicador({ rotulo, valor, Icone, base, sinal }: { rotulo: string; valor: number; Icone: LucideIcon; base: string; sinal?: boolean }) {
  const lado = sinal && valor ? (valor > 0 ? "positivo" : "negativo") : "";
  return (
    <section className={`cartao indicador ${lado}`} aria-label={rotulo}>
      <h2><span className="indicador-icone"><Icone size={15} /></span>{rotulo}</h2>
      <strong key={valor}>{lado && <span className="sinal">{valor > 0 ? "+" : "−"}</span>}{formatarCentavos(lado ? Math.abs(valor) : valor)}</strong>
      <small>{base}</small>
    </section>
  );
}

/** Mensagem curta no rodapé, que também some com suavidade */
function Aviso({ children }: { children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = caixa.current!.parentElement!;
    return () => despedir(area);
  }, []);
  return <div ref={caixa} className="aviso">{children}</div>;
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
      <span><Rotulo acao="Cartão">{cartao.nome}</Rotulo></span>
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
  const [graficosAbertos, setGraficosAbertos] = useState(false);
  const [categoriasAbertas, setCategoriasAbertas] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [formConta, setFormConta] = useState<{ editando: Conta | null } | null>(null);
  const [formCartao, setFormCartao] = useState<{ editando: Cartao | null } | null>(null);
  const [fatura, setFatura] = useState<{ cartaoId: string; mes: string } | null>(null);
  const [dadosAbertos, setDadosAbertos] = useState(false);
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => Promise<string> } | null>(null);
  const [erro, setErro] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [tema, setTema] = useState(document.documentElement.dataset.tema ?? "claro");
  const pedido = useRef(0);
  const pendentes = usePendentes();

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

  // Guarda os nomes para lançar mesmo sem conexão
  useEffect(() => { if (categorias.length && contas.length) listas.guardar({ categorias, contas, cartoes }); }, [categorias, contas, cartoes]);

  /** Envia o que ficou esperando no aparelho */
  const enviar = useCallback(async () => {
    const n = await enviarFila();
    if (!n) return;
    setAviso({ texto: n === 1 ? "1 lançamento enviado" : `${n} lançamentos enviados` });
    await carregar(mes);
  }, [carregar, mes]);
  const esperando = pendentes.some((p) => !p.erro);
  useEffect(() => {
    if (!esperando) return;
    const tentar = () => { if (document.visibilityState === "visible") void enviar(); };
    tentar();
    const t = setInterval(tentar, 15_000);
    window.addEventListener("online", tentar);
    document.addEventListener("visibilitychange", tentar);
    return () => { clearInterval(t); window.removeEventListener("online", tentar); document.removeEventListener("visibilitychange", tentar); };
  }, [esperando, enviar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.desfazer ? 8000 : 3000);
    return () => clearTimeout(t);
  }, [aviso]);

  function trocarTema() {
    const novo = tema === "escuro" ? "claro" : "escuro";
    dissolver(() => { document.documentElement.dataset.tema = novo; flushSync(() => setTema(novo)); });
    try { localStorage.setItem("simplefi-tema", novo); } catch { /* sem armazenamento: vale só agora */ }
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
      else {
        const id = crypto.randomUUID();
        try { await api.criar(d, parcelas, id); } catch (e) {
          if (!(e instanceof FalhaDeRede)) throw e;
          fila.guardar({ id, dados: d, parcelas }); // com o mesmo id: se já tiver chegado, não repete
          setForm(null);
          return setAviso({ texto: "Sem conexão. Guardado neste aparelho para enviar depois." });
        }
      }
      if (d.tipo !== "transferencia") ultimaConta.guardar(d.contaId);
      texto = repeticao ? "Repetição criada" : parcelas > 1 ? `Compra lançada em ${parcelas} parcelas` : "Lançamento salvo";
    }
    texto = await comLimite(texto, d);
    setForm(null);
    setAviso({ texto });
    await irPara(d);
  }

  /** Acrescenta ao aviso quando a categoria chega perto do limite do mês ou passa dele. */
  async function comLimite(texto: string, d: DadosLancamento): Promise<string> {
    const c = d.tipo === "saida" ? porId.get(d.categoriaId) : undefined;
    if (!c?.limite) return texto;
    const m = await api.mes(d.data.slice(0, 7)).catch(() => null);
    const gasto = m?.lancamentos.reduce((s, l) => s + (l.tipo === "saida" && l.categoriaId === c.id ? l.valor : 0), 0) ?? 0;
    if (gasto > c.limite) return `${texto}. ${c.nome} passou ${formatarCentavos(gasto - c.limite)} do limite do mês`;
    if (gasto >= c.limite * PERTO) return `${texto}. ${c.nome} já usou ${Math.floor((gasto / c.limite) * 100)}% do limite do mês`;
    return texto;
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
    setAviso({ texto: await comLimite("Lançamento confirmado", d), desfazer: async () => { await api.excluir(l.id); return "Voltou a ser previsto"; } });
    await irPara(d);
  }

  /** Um toque: usa o valor e a data previstos. */
  async function confirmarDireto(p: Previsto) {
    setConfirmando(true);
    try {
      await api.confirmarPrevisto(p.recorrenciaId, p.data, p)
        .then(async (l) => concluir(await comLimite("Lançamento confirmado", p), async () => { await api.excluir(l.id); return "Voltou a ser previsto"; }));
    } catch (e) {
      setAviso({ texto: (e as Error).message });
      await carregar(mes);
    }
    setConfirmando(false);
  }

  /** Ações extras do formulário, conforme o que está aberto */
  function acoesDoForm(): { rotulo: Acao; executar: () => Promise<void> }[] | undefined {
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
  const abrirLancamento = useCallback((l: Lancamento) => {
    if (l.tipo === "transferencia" && l.fatura) setFatura({ cartaoId: l.contaDestinoId, mes: l.fatura });
    else setForm({ tipo: "editar", lancamento: l });
  }, []);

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
  // Categoria com limite aparece mesmo antes do primeiro gasto
  const planejadas = categorias.filter((c) => c.limite && !c.arquivada && !gastos.some(([id]) => id === c.id));

  const hoje = dataLocal();
  const ativas = contas.filter((c) => !c.arquivada);
  const arquivadas = contas.filter((c) => c.arquivada);
  const cartoesAtivos = cartoes.filter((c) => !c.arquivada);
  const cartoesArquivados = cartoes.filter((c) => c.arquivada);
  const mostrarConta = contas.length + cartoes.length > 1;
  const cartaoAberto = fatura && cartoes.find((c) => c.id === fatura.cartaoId);
  const pronto = categorias.length > 0 && contas.length > 0;
  const maior = gastos[0]?.[1] ?? 1;

  const [nomeMes, ...resto] = nomeDoMes(mes).split(" ");

  return (
    <>
      <header className="cabecalho">
        <Nome />
        <div className="topo">
          <Lupa />
          <Logo />
          <nav className="topo-nav" aria-label="Seções">
            <button onClick={() => setGraficosAbertos(true)} className="vira"><ChartColumn size={18} aria-hidden="true" /><span>Gráficos</span></button>
            <button onClick={() => setRecorrentesAbertos(true)} className="vira"><Repeat size={18} aria-hidden="true" /><span>Recorrentes</span></button>
            <button onClick={() => setDadosAbertos(true)} className="vira"><Database size={18} aria-hidden="true" /><span>Dados e segurança</span></button>
          </nav>
          <button className="vira" onClick={trocarTema} aria-label={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"}>
            {tema === "escuro" ? <Sun size={18} /> : <Moon size={18} />}<span>{tema === "escuro" ? "Tema claro" : "Tema escuro"}</span>
          </button>
        </div>
      </header>

      <main>
        <div className="heroi largura" onPointerMove={iluminar}>
          <h1 key={mes}><span>{nomeMes}</span> <em>{resto.join(" ")}</em></h1>
          <p className="chamada">{atual && <span key={mes}>{gastos[0] ? <>Maior gasto do mês: <b>{porId.get(gastos[0][0])?.nome}, {formatarCentavos(gastos[0][1])}</b></> : "Nenhuma saída registrada neste mês."}</span>}</p>
          <div className="cabecalho-acoes">
            <nav className="meses" aria-label="Trocar mês">
              <button onClick={() => mudarMes(somarMeses(mes, -1))} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
              <button onClick={() => mudarMes(hoje.slice(0, 7))} disabled={mes === hoje.slice(0, 7)}><Rotulo acao="Este mês" /></button>
              <button onClick={() => mudarMes(somarMeses(mes, 1))} aria-label="Próximo mês"><ChevronRight size={18} /></button>
            </nav>
            <button className="botao botao-novo" aria-label="Novo lançamento" disabled={!pronto} onClick={() => setForm({ tipo: "novo" })}>
              <Plus size={20} /><span>Novo lançamento</span>
            </button>
          </div>
          <Escultura />
        {atual && (
            <div className="indicadores">
              <Indicador rotulo="Saldo hoje" valor={atual.saldo} Icone={Wallet} base={cartoes.length ? "contas, sem os cartões" : "todas as contas"} />
              <Indicador rotulo="Entradas" valor={atual.entradas} Icone={ArrowDownLeft} base={comparar(atual.entradas, atual.anterior.entradas)} />
              <Indicador rotulo="Saídas" valor={atual.saidas} Icone={ArrowUpRight} base={comparar(atual.saidas, atual.anterior.saidas)} />
              <Indicador rotulo="Resultado" valor={atual.entradas - atual.saidas} Icone={Scale} sinal
                base={atual.entradas > atual.saidas ? "sobrou no mês" : atual.entradas < atual.saidas ? "faltou no mês" : "entradas menos saídas"} />
            </div>
        )}
        </div>

        <div className="largura conteudo">
        {erro && (
          <p className="erro" role="alert">{erro}{" "}
            <button className="link" onClick={() => { void iniciar(); void carregar(mes); }}><Rotulo acao="Tentar de novo" /></button>
          </p>
        )}

        {atual && (
          <>

            <Pendentes listas={{ categorias, contas, cartoes }} aoEnviar={() => void enviar()} />
            <section className="cartao contas" aria-labelledby="t-contas">
              <div className="cartao-topo">
                <h2 id="t-contas">Contas</h2>
                <span className="cartao-links">
                  <button className="link" onClick={() => setFormConta({ editando: null })}><Rotulo acao="Nova conta" /></button>
                  <button className="link" onClick={() => setFormCartao({ editando: null })}><Rotulo acao="Novo cartão" /></button>
                </span>
              </div>
              <ul className="contas-lista" ref={deslizar}>
                {ativas.map((c) => (
                  <li key={c.id}>
                    <button className="conta" title="Editar conta" onClick={() => setFormConta({ editando: c })}>
                      <span><Rotulo acao="Conta">{c.nome}</Rotulo></span><b>{formatarCentavos(c.saldo)}</b>
                    </button>
                  </li>
                ))}
              </ul>
              {arquivadas.length > 0 && (
                <details className="arquivadas">
                  <summary><Rotulo acao="Arquivadas" /> ({arquivadas.length})</summary>
                  <ul className="contas-lista" ref={deslizar}>
                    {arquivadas.map((c) => (
                      <li key={c.id}>
                        <button className="conta" title="Abrir conta arquivada" onClick={() => setFormConta({ editando: c })}>
                          <span><Rotulo acao="Conta">{c.nome}</Rotulo></span><b>{formatarCentavos(c.saldo)}</b>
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
                <ul className="contas-lista" ref={deslizar}>
                  {cartoesAtivos.map((c) => (
                    <li key={c.id}><CartaoResumo cartao={c} hoje={hoje} aoAbrir={(m) => setFatura({ cartaoId: c.id, mes: m })} /></li>
                  ))}
                </ul>
                {cartoesArquivados.length > 0 && (
                  <details className="arquivadas">
                    <summary><Rotulo acao="Cartões arquivados" /> ({cartoesArquivados.length})</summary>
                    <ul className="contas-lista" ref={deslizar}>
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
                <ul ref={deslizar}>
                  {atual.previstos.map((p) => {
                    const c = p.tipo === "transferencia" ? undefined : porId.get(p.categoriaId);
                    const nome = p.descricao || (c?.nome ?? "Transferência");
                    return (
                      <li key={`${p.recorrenciaId} ${p.data}`} className="previsto">
                        <button className="lancamento" title="Ajustar ou pular" disabled={!pronto} onClick={() => setForm({ tipo: "confirmar", previsto: p })}>
                          <Icone categoria={c} />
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
              <ListaLancamentos mes={mes} hoje={hoje} lancamentos={lancamentos} categorias={categorias} contas={contas} cartoes={cartoes}
                categoria={filtroCategoria} aoFiltrarCategoria={setFiltroCategoria} aoAbrir={abrirLancamento} />

              <section className="cartao" aria-labelledby="t-cat">
                <div className="cartao-topo">
                  <h2 id="t-cat">Categorias</h2>
                  {filtroCategoria && <button className="link" onClick={() => setFiltroCategoria("")}><Rotulo acao="Limpar filtro" /></button>}
                  {!filtroCategoria && <button className="link" onClick={() => setCategoriasAbertas(true)}><Rotulo acao="Editar categorias" /></button>}
                </div>
                {gastos.length + planejadas.length === 0 && <p className="vazio">Sem saídas neste mês.</p>}
                <ul className="gastos" ref={deslizar}>
                  {[...gastos, ...planejadas.map((c) => [c.id, 0] as const)].map(([id, total]) => {
                    const c = porId.get(id), limite = c?.limite;
                    const uso = limite ? total / limite : 0;
                    return (
                      <li key={id}>
                        <button aria-pressed={filtroCategoria === id} title="Filtrar a lista"
                          onClick={() => setFiltroCategoria(filtroCategoria === id ? "" : id)}>
                          <span className="gasto-nome"><Icone categoria={c} />{c?.nome}</span>
                          <b>{formatarCentavos(total)}</b>
                          <span className="barra"><i style={{ ...pintar(c?.cor ?? "#8d8d92"), width: `${Math.min(1, limite ? uso : total / maior) * 100}%` }} /></span>
                          {limite && (
                            <small className={uso > 1 ? "vencida" : undefined}>
                              {uso > 1 ? `Passou ${formatarCentavos(total - limite)} do limite de ${formatarCentavos(limite)}`
                                : `${uso >= PERTO ? "Perto do limite: " : ""}${Math.floor(uso * 100)}% de ${formatarCentavos(limite)}`}
                            </small>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </>
        )}
        </div>
      </main>

      <div className="aviso-area" role="status">
        {aviso && (
          <Aviso key={aviso.texto}>{aviso.texto}
            {aviso.desfazer && <button onClick={() => void desfazer(aviso.desfazer!)}><Rotulo acao="Desfazer" /></button>}
          </Aviso>
        )}
      </div>

      {form && (
        <FormLancamento categorias={categorias} contas={contas} cartoes={cartoes} modo={form} acoes={acoesDoForm()}
          ultimaConta={ultimaConta.ler()}
          dataInicial={mes === hoje.slice(0, 7) ? hoje : `${mes}-01`}
          aoSalvar={salvar} aoExcluir={excluir} aoFechar={() => setForm(null)} />
      )}

      {graficosAbertos && (
        <JanelaGraficos ate={mes < hoje.slice(0, 7) ? mes : hoje.slice(0, 7)} categorias={porId} aoFechar={() => setGraficosAbertos(false)} />
      )}

      {categoriasAbertas && (
        <JanelaCategorias categorias={categorias} aoMudar={iniciar} aoFechar={() => setCategoriasAbertas(false)} />
      )}

      {recorrentesAbertos && (
        <JanelaRecorrentes categorias={porId} aoFechar={() => setRecorrentesAbertos(false)}
          aoAbrir={(r) => { setRecorrentesAbertos(false); setForm({ tipo: "recorrente", recorrencia: r }); }} />
      )}

      {dadosAbertos && (
        <JanelaDados mes={mes} aoImportar={() => { setDadosAbertos(false); setImportando(true); }} aoFechar={() => setDadosAbertos(false)}
          aoRestaurar={async (arquivo) => {
            await api.restaurarBackup(arquivo);
            setDadosAbertos(false);
            setAviso({ texto: "Dados restaurados" });
            setFiltroCategoria("");
            await Promise.all([iniciar(), carregar(mes)]);
          }} />
      )}

      {importando && (
        <JanelaImportar categorias={categorias} contas={ativas} aoFechar={() => setImportando(false)}
          aoImportar={async ({ lote, importados }) => {
            setImportando(false);
            setAviso({
              texto: importados === 1 ? "1 lançamento importado" : `${importados} lançamentos importados`,
              desfazer: importados ? async () => { await api.desfazerImportacao(lote); return "Importação desfeita"; } : undefined,
            });
            await carregar(mes);
          }} />
      )}

      {fatura && cartaoAberto && (
        <JanelaFatura key={fatura.cartaoId} cartao={cartaoAberto} mes={fatura.mes} contas={ativas} categorias={porId}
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
