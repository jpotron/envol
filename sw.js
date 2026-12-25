// Service worker d'Envol : permet d'installer le jeu et d'y jouer sans Internet après un premier chargement.
// - le jeu (page, js/, moteur/) : réseau d'abord, pour recevoir les mises à jour ; la copie en cache sert hors ligne
// - bibliothèques, textures, modèles, ciels : cache d'abord (gros fichiers qui ne changent pas)
// À chaque publication : changer VERSION ici ET data-version, data-date dans index.html (la même valeur).
// LOURD ne change que si un fichier de assets/ ou lib/ change : les 100 Mo ne sont ainsi téléchargés qu'une fois.
const VERSION='envol-v3',LOURD='envol-v2';
const JEU=['./','index.html','manifest.webmanifest','icones/icone-192.png','icones/icone-512.png','js/image.js',
  ...['cadence','ecran','gpu','majour','maths','nuanceurs','ombres','puce','semis','trois'].map(m=>'moteur/'+m+'.js')];
const GROS=['lib/three/build/three.module.js','lib/ez-tree/build/ez-tree.es.js'],lourd=u=>/\/(assets|lib)\//.test(new URL(u,location).pathname);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(VERSION),l=await caches.open(LOURD);
  await c.addAll(JEU.map(f=>new Request(f,{cache:'no-cache'})));for(const f of GROS)if(!await l.match(f))await l.add(f);await self.skipWaiting();})()));
// ne toucher qu'aux caches d'Envol : les autres jeux partagent la même adresse
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('envol-')&&k!==VERSION&&k!==LOURD)await caches.delete(k);
  const l=await caches.open(LOURD);for(const q of await l.keys())if(!lourd(q.url))await l.delete(q);await self.clients.claim();})()));
self.addEventListener('message',e=>{const urls=e.data&&e.data.cache;if(!Array.isArray(urls))return;
  e.waitUntil(caches.open(LOURD).then(c=>Promise.all(urls.filter(u=>new URL(u).origin===location.origin&&lourd(u)).map(u=>c.match(u,{ignoreSearch:true}).then(hit=>hit||c.add(u).catch(()=>{}))))));});
self.addEventListener('fetch',e=>{const req=e.request;if(req.method!=='GET')return;const url=new URL(req.url);if(url.origin!==location.origin)return;
  const range=(nom,r)=>{if(r.ok&&r.status===200){const cp=r.clone();caches.open(nom).then(c=>c.put(req,cp)).catch(()=>{});}return r;};
  if(lourd(req.url)){e.respondWith(caches.open(LOURD).then(c=>c.match(req)).then(hit=>hit||fetch(req).then(r=>range(LOURD,r))));return;}
  e.respondWith(fetch(req.mode==='navigate'?req.url:req,{cache:'no-cache'}).then(r=>range(VERSION,r)).catch(()=>caches.open(VERSION).then(c=>c.match(req,{ignoreSearch:true}).then(r=>r||c.match('index.html')))));});
