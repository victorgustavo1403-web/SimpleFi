import { useEffect, useRef } from "react";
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
      {/* Para a Lupa. O ruído é calculado: o Safari não é confiável com feImage. */}
      <filter id="lupa" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.01 0.025" numOctaves="2" seed="15" result="ruido" />
        <feDisplacementMap in="SourceGraphic" in2="ruido" scale="100" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

/**
 * Distorção da barra no Safari e no Firefox, que não entortam o que está atrás de um elemento, só o próprio elemento.
 * A barra leva dentro uma cópia parada da página, que acompanha a rolagem, e o filtro entorta a cópia.
 */
export function Lupa() {
  const lugar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vidro = lugar.current, pagina = document.querySelector("main");
    if (!vidro || !pagina || "lente" in document.documentElement.dataset) return;
    let copia: HTMLElement | null = null, quadro = 0, espera: ReturnType<typeof setTimeout> | undefined;

    const acompanhar = () => {
      quadro = 0;
      if (!copia) return;
      const a = pagina.getBoundingClientRect(), b = vidro.getBoundingClientRect();
      copia.style.width = `${a.width}px`;
      copia.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
    };
    const agendar = () => { quadro ||= requestAnimationFrame(acompanhar); };
    const copiar = () => {
      espera = undefined;
      const nova = pagina.cloneNode(true) as HTMLElement;
      nova.querySelectorAll("[id], [name], [for]").forEach((e) => { for (const n of ["id", "name", "for"]) e.removeAttribute(n); });
      copia = nova;
      acompanhar();
      vidro.replaceChildren(nova);
    };
    // Várias mudanças seguidas viram uma cópia só
    const refazer = () => { espera ??= setTimeout(copiar, 150); };

    copiar();
    const mudancas = new MutationObserver(refazer);
    mudancas.observe(pagina, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "aria-pressed", "hidden"] });
    const tamanho = new ResizeObserver(agendar);
    tamanho.observe(pagina);
    window.addEventListener("scroll", agendar, { passive: true });
    return () => {
      mudancas.disconnect();
      tamanho.disconnect();
      window.removeEventListener("scroll", agendar);
      cancelAnimationFrame(quadro);
      clearTimeout(espera);
      vidro.replaceChildren();
    };
  }, []);
  return <div className="lupa" aria-hidden="true" inert><div ref={lugar} /></div>;
}
