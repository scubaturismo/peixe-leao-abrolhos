// Guarda os arquivos do app para abrir sem internet.
// Ao mudar qualquer arquivo, aumente a versão abaixo para os celulares baixarem a nova.
const VERSAO = "peixe-leao-v5";
const ARQUIVOS = ["./", "index.html", "style.css", "config.js", "grid.js", "app.js", "manifest.json", "icon-192.png", "icon-512.png", "logo.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // envio para a planilha passa direto
  e.respondWith(
    fetch(e.request)
      .then((r) => { const c = r.clone(); caches.open(VERSAO).then((k) => k.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
