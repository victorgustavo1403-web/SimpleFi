import { useEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { api } from "./api.ts";
import { Icone, pintar } from "./Icone.tsx";
import { deslizar } from "./movimento.ts";
import { Rotulo } from "./Rotulo.tsx";
import { Janela } from "./Janela.tsx";
import { nomeDoMes } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import { escala } from "../shared/escala.ts";
import type { Categoria, Graficos } from "../shared/tipos.ts";

interface Props {
  /** Último mês do período */
  ate: string;
  categorias: Map<string, Categoria>;
  aoFechar: () => void;
}
type Ponto = Graficos["meses"][number];

const curto = (mes: string) => new Date(`${mes}-01T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const ALTURA = 190, TOPO = 10, BASE = 164, ESQUERDA = 52;

/** Eixos e leitura por mês, comuns aos dois gráficos. `desenhar` recebe as posições já calculadas. */
function Grafico({ titulo, meses, valores, legenda, desenhar }: {
  titulo: string;
  meses: Ponto[];
  valores: number[];
  legenda: (p: Ponto) => ReactNode;
  desenhar: (x: (i: number) => number, y: (v: number) => number, faixa: number, ativo: number) => ReactNode;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(320);
  const [apontado, setApontado] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setLargura(Math.max(240, e!.contentRect.width)));
    o.observe(caixa.current!);
    return () => o.disconnect();
  }, []);

  const marcas = escala(valores);
  const min = marcas[0]!, max = marcas.at(-1)!;
  const faixa = (largura - ESQUERDA) / meses.length;
  const x = (i: number) => ESQUERDA + faixa * (i + 0.5);
  const y = (v: number) => BASE - ((v - min) / (max - min)) * (BASE - TOPO);
  const ativo = Math.min(apontado ?? meses.length - 1, meses.length - 1);
  const salto = Math.ceil(34 / faixa); // sem espaço, mostra um mês sim, outro não

  function apontar(e: PointerEvent) {
    const i = Math.floor((e.clientX - caixa.current!.getBoundingClientRect().left - ESQUERDA) / faixa);
    setApontado(Math.min(Math.max(i, 0), meses.length - 1));
  }

  return (
    <figure className="grafico" aria-label={titulo}>
      <h3>{titulo}</h3>
      <div className="grafico-legenda"><b>{nomeDoMes(meses[ativo]!.mes)}</b>{legenda(meses[ativo]!)}</div>
      <div ref={caixa} onPointerMove={apontar} onPointerDown={apontar} onPointerLeave={(e) => { if (e.pointerType === "mouse") setApontado(null); }}>
        <svg width={largura} height={ALTURA} aria-hidden="true">
          <rect className="faixa" x={x(ativo) - faixa / 2} y={TOPO} width={faixa} height={BASE - TOPO} rx="8" />
          {marcas.map((m) => (
            <g key={m}>
              <line className={m === 0 ? "zero" : undefined} x1={ESQUERDA} x2={largura} y1={y(m)} y2={y(m)} />
              <text x={ESQUERDA - 8} y={y(m) + 4} textAnchor="end">{compacto.format(m / 100)}</text>
            </g>
          ))}
          {desenhar(x, y, faixa, ativo)}
          {meses.map((p, i) => (meses.length - 1 - i) % salto === 0 && <text key={p.mes} x={x(i)} y={ALTURA - 6} textAnchor="middle">{curto(p.mes)}</text>)}
        </svg>
      </div>
    </figure>
  );
}

/** Barra com as pontas de cima arredondadas */
function Barra({ x, topo, base, largura, classe }: { x: number; topo: number; base: number; largura: number; classe: string }) {
  const h = base - topo, r = Math.min(4, h, largura / 2);
  if (h <= 0) return null;
  return <path className={classe} d={`M${x} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${largura - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />;
}

export function JanelaGraficos({ ate, categorias, aoFechar }: Props) {
  const [quantos, setQuantos] = useState(6);
  const [dados, setDados] = useState<Graficos | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let valido = true; // descarta a resposta de um período que já foi trocado
    api.graficos(ate, quantos).then((d) => { if (valido) { setDados(d); setErro(""); } }, (e: Error) => { if (valido) setErro(e.message); });
    return () => { valido = false; };
  }, [ate, quantos]);

  const meses = dados?.meses ?? [];
  const soma = (campo: "entradas" | "saidas") => meses.reduce((s, m) => s + m[campo], 0);
  const saidas = soma("saidas");
  const maior = dados?.categorias[0]?.total ?? 1;

  return (
    <Janela titulo="Gráficos" larga aoEnviar={(e) => e.preventDefault()} aoFechar={aoFechar}>
      <div className="segmentos" role="group" aria-label="Período">
        {[3, 6, 12].map((n) => <button key={n} type="button" aria-pressed={quantos === n} onClick={() => setQuantos(n)}><Rotulo acao="Período">{n} meses</Rotulo></button>)}
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {dados && (
        <>
          <Grafico titulo="Entradas e saídas" meses={meses} valores={meses.flatMap((m) => [m.entradas, m.saidas])}
            legenda={(p) => (
              <>
                <span><i className="serie-entrada" />Entradas {formatarCentavos(p.entradas)}</span>
                <span><i className="serie-saida" />Saídas {formatarCentavos(p.saidas)}</span>
              </>
            )}
            desenhar={(x, y, faixa) => {
              const l = Math.min(22, faixa * 0.34);
              return meses.map((m, i) => (
                <g key={m.mes}>
                  <Barra classe="serie-entrada" x={x(i) - l - 1} largura={l} topo={y(m.entradas)} base={y(0)} />
                  <Barra classe="serie-saida" x={x(i) + 1} largura={l} topo={y(m.saidas)} base={y(0)} />
                </g>
              ));
            }} />

          <Grafico titulo="Saldo no fim do mês" meses={meses} valores={meses.map((m) => m.saldo)}
            legenda={(p) => <span>{formatarCentavos(p.saldo)}</span>}
            desenhar={(x, y, _faixa, ativo) => (
              <>
                <polyline className="linha" points={meses.map((m, i) => `${x(i)},${y(m.saldo)}`).join(" ")} />
                <circle className="ponto" cx={x(ativo)} cy={y(meses[ativo]!.saldo)} r="5" />
              </>
            )} />
          <p className="form-nota">Soma das contas, sem os cartões. No mês atual, vale o saldo de hoje.</p>

          <section className="grafico" aria-labelledby="t-periodo">
            <h3 id="t-periodo">Saídas por categoria no período</h3>
            {dados.categorias.length === 0 && <p className="vazio">Sem saídas no período.</p>}
            <ul className="gastos" ref={deslizar}>
              {dados.categorias.map(({ categoriaId, total }) => {
                const c = categorias.get(categoriaId);
                return (
                  <li key={categoriaId} className="gasto">
                    <span className="gasto-nome"><Icone categoria={c} />{c?.nome}</span>
                    <span><b>{formatarCentavos(total)}</b> <small>{Math.round((total / saidas) * 100)}%</small></span>
                    <span className="barra"><i style={{ ...(c && pintar(c.cor)), width: `${(total / maior) * 100}%` }} /></span>
                  </li>
                );
              })}
            </ul>
          </section>

          <details className="arquivadas"><summary><Rotulo acao="Ver em tabela" /></summary>
            <div className="tabela" role="region" aria-label="Valores por mês" tabIndex={0}>
              <table>
                <thead><tr><th scope="col">Mês</th><th scope="col">Entradas</th><th scope="col">Saídas</th><th scope="col">Saldo</th></tr></thead>
                <tbody>
                  {meses.map((m) => (
                    <tr key={m.mes}><th scope="row">{nomeDoMes(m.mes)}</th><td>{formatarCentavos(m.entradas)}</td><td>{formatarCentavos(m.saidas)}</td><td>{formatarCentavos(m.saldo)}</td></tr>
                  ))}
                </tbody>
                <tfoot><tr><th scope="row">Total</th><td>{formatarCentavos(soma("entradas"))}</td><td>{formatarCentavos(saidas)}</td><td /></tr></tfoot>
              </table>
            </div>
          </details>
        </>
      )}
    </Janela>
  );
}
