/* Banca Pro: service worker.
   Abre na hora com a cópia guardada no aparelho e confere a versão nova em segundo plano.
   Quando o site muda, o app recebe um aviso para atualizar com um toque.
   Dados (Firebase, login) nunca passam por aqui: vão direto para a nuvem. */
const VERSAO = 'bancapro-v2';
const PAGINA = './index.html';
const SINAL = './__nova-versao';
const BASE = [PAGINA, './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== 'bancapro-fixos').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* a página: cópia na hora, atualização em segundo plano */
async function pagina(e){
  const cache = await caches.open(VERSAO);
  const guardada = await cache.match(PAGINA);
  /* quem abre agora recebe a cópia mais nova que existe: o sinal de versão nova pode sair */
  if(guardada) await cache.delete(SINAL);
  /* cópia para comparar: o corpo de 'guardada' vai para a tela e não pode ser lido de novo */
  const comparar = guardada ? guardada.clone() : null;
  const rede = fetch(e.request, { cache: 'no-cache' }).then(async res => {
    if(!res || !res.ok) return res;
    const nova = await res.clone().text();
    const antiga = comparar ? await comparar.text() : null;
    await cache.put(PAGINA, res.clone());
    if(antiga !== null && antiga !== nova){
      await cache.put(SINAL, new Response(String(Date.now())));
      const clientes = await self.clients.matchAll({ type: 'window' });
      clientes.forEach(c => c.postMessage({ tipo: 'nova-versao' }));
    }
    return res;
  }).catch(() => null);
  if(guardada){ e.waitUntil(rede); return guardada; }
  return (await rede) || Response.error();
}
/* arquivos que não mudam (fonte, Firebase com versão no endereço): guardados de vez */
async function fixo(req){
  const cache = await caches.open('bancapro-fixos');
  const g = await cache.match(req);
  if(g) return g;
  const res = await fetch(req);
  if(res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}
/* ícones e manifesto: cópia na hora, renovada em segundo plano */
async function proprio(e){
  const cache = await caches.open(VERSAO);
  const g = await cache.match(e.request);
  const rede = fetch(e.request).then(res => { if(res && res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => null);
  if(g){ e.waitUntil(rede); return g; }
  return (await rede) || Response.error();
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin === self.location.origin){
    const ehPagina = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    e.respondWith(ehPagina ? pagina(e) : proprio(e));
    return;
  }
  if(url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com' || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))){
    e.respondWith(fixo(req));
  }
  /* todo o resto (Firestore, login do Google) segue direto para a rede */
});
