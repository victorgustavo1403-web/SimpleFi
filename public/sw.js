// Guarda só a "casca" do app (tela, estilo e letras), para abrir e avisar quando o computador está desligado.
// Nada de /api passa por aqui: saldos e histórico não ficam guardados no aparelho.
// Só o que foi lançado sem conexão espera nele, até ser enviado (src/fila.ts).
const CACHE = "simplefi-casca-1";

async function guardarCasca(resposta) {
  const cache = await caches.open(CACHE);
  const html = await resposta.clone().text();
  const arquivos = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  const guardada = await cache.match("/");
  if (guardada && (await guardada.text()) === html) return;
  await cache.addAll(arquivos);
  await cache.put("/", resposta);
  for (const pedido of await cache.keys()) {
    const { pathname } = new URL(pedido.url);
    if (pathname.startsWith("/assets/") && !arquivos.includes(pathname)) await cache.delete(pedido); // versão antiga
  }
}

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(fetch("/", { cache: "no-store" }).then(guardarCasca));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api")) return;

  if (e.request.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const r = await fetch(e.request, { signal: AbortSignal.timeout(6000) });
        if (r.ok) e.waitUntil(guardarCasca(r.clone()).catch(() => {}));
        return r;
      } catch {
        return (await caches.match("/")) ?? Response.error();
      }
    })());
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith((async () => {
      const guardado = await caches.match(e.request);
      if (guardado) return guardado;
      const r = await fetch(e.request);
      if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); }
      return r;
    })());
  } else {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request)) ?? Response.error()));
  }
});
