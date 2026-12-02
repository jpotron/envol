// Petit serveur local pour jouer : node serveur.js  puis ouvrir http://localhost:8765
const http=require('http'),fs=require('fs'),path=require('path');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.gltf':'model/gltf+json','.bin':'application/octet-stream','.hdr':'application/octet-stream','.json':'application/json','.webmanifest':'application/manifest+json','.glb':'model/gltf-binary','.svg':'image/svg+xml'};
http.createServer((req,res)=>{
  let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';
  const p=path.join(__dirname,path.normalize(f).replace(/^(\.\.[\/\\])+/,''));
  fs.readFile(p,(e,d)=>{if(e){res.writeHead(404);return res.end('404');}res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream'});res.end(d);});
}).listen(8765,()=>console.log('Jeu prêt sur http://localhost:8765'));
