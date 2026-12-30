import type { PointerEvent } from "react";
import ruido from "./ruido-vidro.png";

/** Peça central: o "S" da marca como escultura. Só as órbitas passam pela frente. */
export function Escultura() {
  return (
    <div className="escultura" aria-hidden="true">
      <div className="luzes"><i className="feixes" /><i className="clarao" /><i className="reflexo" /><i className="chao" />{[1, 2, 3, 4].map((n) => <i key={n} className={`bola bola-${n}`} />)}</div>
      {[1, 2, 3].map((n) => <div key={n} className={`orbita orbita-${n}`}><s><s><b /></s></s></div>)}
      <i />
      {[1, 2, 3].map((n) => <div key={n} className={`orbita orbita-${n} frente`}><s><s><b /></s></s></div>)}
    </div>
  );
}

/** Leva a luz dos cartões de vidro para onde o mouse está. */
export function iluminar(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse") return;
  for (const c of e.currentTarget.querySelectorAll<HTMLElement>(".indicador")) {
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", `${e.clientX - r.left}px`);
    c.style.setProperty("--my", `${e.clientY - r.top}px`);
  }
}

/**
 * Filtro usado pelo CSS (--liquido) para entortar o que está atrás do vidro, com os valores da barra do Notice.
 * O ruído (baseFrequency 0.01 0.025, numOctaves 200, seed 15, desfoque 2.5) já vem pronto em ruido-vidro.png:
 * calculado na hora, como lá, a rolagem travava.
 */
export function Lente() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <filter id="liquid-glass" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
        <feImage href={ruido} x="0" y="0" width="1120" height="200" preserveAspectRatio="none" result="ruido" />
        <feDisplacementMap in="SourceGraphic" in2="ruido" scale="100" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
