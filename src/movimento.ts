import autoAnimate from "@formkit/auto-animate";

const calma = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Mesmos tempos e curvas de "movimento", em estilos.css. Para o `ref` de uma lista: itens entram, saem e trocam de lugar deslizando. */
export const deslizar = (lista: HTMLElement | null) => {
  if (lista) autoAnimate(lista, { duration: 220, easing: "cubic-bezier(0.4, 0.14, 0.3, 1)" });
};

/** O React tira o elemento da tela na hora. Uma cópia sem função nenhuma fica por um instante, só para sumir com suavidade. */
export function despedir(original: HTMLElement, preparar?: (copia: HTMLElement) => void) {
  if (calma()) return;
  const copia = original.cloneNode(true) as HTMLElement;
  for (const a of ["open", "id", "role", "aria-labelledby"]) copia.removeAttribute(a);
  copia.querySelectorAll("[id], [name]").forEach((e) => { e.removeAttribute("id"); e.removeAttribute("name"); });
  copia.classList.add("saindo");
  copia.inert = true;
  document.body.append(copia);
  preparar?.(copia);
  setTimeout(() => copia.remove(), 220);
}

/** Troca a tela inteira de uma aparência para outra, uma dissolvendo na outra. */
export function dissolver(mudar: () => void) {
  if (calma() || !document.startViewTransition) return mudar();
  document.startViewTransition(mudar);
}
