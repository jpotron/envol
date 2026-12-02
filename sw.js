// Service worker d'Envol : permet d'installer le jeu et d'y jouer sans Internet après un premier chargement.
// - la page (index.html) : réseau d'abord, pour recevoir les mises à jour ; la copie en cache sert hors ligne
// - bibliothèques, textures, modèles, ciels : cache d'abord (gros fichiers qui ne changent pas)
// Changer VERSION quand les ressources (assets/, lib/) changent, pour vider l'ancien cache.
const VERSION='envol-v1';
const CORE=['./','index.html','manifest.webmanifest','icones/icone-192.png','icones/icone-512.png',
  'lib/three/build/three.module.js','lib/ez-tree/build/ez-tree.es.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('message',e=>{const urls=e.data&&e.data.cache;if(!Array.isArray(urls))return;
  e.waitUntil(caches.open(VERSION).then(c=>Promise.all(urls.filter(u=>new URL(u).origin===location.origin).map(u=>c.match(u,{ignoreSearch:true}).then(hit=>hit||c.add(u).catch(()=>{}))))));});
self.addEventListener('fetch',e=>{const req=e.request;if(req.method!=='GET')return;const url=new URL(req.url);if(url.origin!==location.origin)return;
  const page=req.mode==='navigate'||url.pathname.endsWith('/')||url.pathname.endsWith('.html')||url.pathname.endsWith('.webmanifest');
  if(page){e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(VERSION).then(c=>c.put(req,cp));}return r;}).catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));return;}
  e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(VERSION).then(c=>c.put(req,cp));}return r;})));});
