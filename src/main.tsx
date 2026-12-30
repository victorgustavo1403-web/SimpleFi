import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Lenis from "lenis";
import "@fontsource-variable/figtree";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "lenis/dist/lenis.css";
import "./estilos.css";
import { Porta } from "./Porta.tsx";

// Só os navegadores Chromium entortam a imagem atrás do vidro; nos outros fica o desfoque
if ("userAgentData" in navigator) document.documentElement.dataset.lente = "";

// Rolagem suave com a roda do mouse. No toque fica a do aparelho, que já é suave.
// Janelas e listas rolam por conta própria, e quem pede menos movimento no sistema fica com a rolagem comum.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  new Lenis({ autoRaf: true, lerp: 0.16, prevent: (el) => el.matches("dialog, .lista") });
}

// Enquanto a página rola, as luzes das órbitas param (estilos.css): sobra fôlego para a rolagem
let parou: ReturnType<typeof setTimeout>;
addEventListener("scroll", () => {
  document.documentElement.classList.add("rolando");
  clearTimeout(parou);
  parou = setTimeout(() => document.documentElement.classList.remove("rolando"), 160);
}, { passive: true });

createRoot(document.getElementById("raiz")!).render(<StrictMode><Porta /></StrictMode>);

// Permite instalar e abrir mesmo com o computador desligado (só a tela, sem os dados)
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
