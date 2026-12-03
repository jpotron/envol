// Génère les icônes de l'application (PNG) : ciel de nuit, croissant de lune, balai doré, étincelles.
// Usage : node outils/icone.js   → icones/icone-192.png, icone-512.png, icone-maskable-512.png
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const OUT=path.join(__dirname,'..','icones');fs.mkdirSync(OUT,{recursive:true});
const crcT=new Int32Array(256).map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c;});
const crc=b=>{let c=-1;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return (c^-1)>>>0;};
function png(W,H,rgba){const ch=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
  const raw=Buffer.alloc((W*4+1)*H);for(let y=0;y<H;y++){raw[y*(W*4+1)]=0;rgba.copy(raw,y*(W*4+1)+1,y*W*4,(y+1)*W*4);}
  const ih=Buffer.alloc(13);ih.writeUInt32BE(W,0);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',zlib.deflateSync(raw,{level:9})),ch('IEND',Buffer.alloc(0))]);}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const sm=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t);};
function segD(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,t=cl(((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy));return Math.hypot(px-ax-dx*t,py-ay-dy*t);}
function star4(px,py,cx,cy,r){const x=Math.abs(px-cx)/r,y=Math.abs(py-cy)/r;return Math.pow(x,.5)+Math.pow(y,.5)<1?1-(Math.pow(x,.5)+Math.pow(y,.5)):0;}
function colorAt(u,v,k){ // k : facteur d'échelle du dessin autour du centre (zone sûre des icônes adaptatives)
  const bg=mix([46,34,104],[10,9,28],cl(Math.hypot(u-.5,v-.38)/.72));let c=bg;
  const x=.5+(u-.5)/k,y=.5+(v-.5)/k;const aa=.004/k;
  // petites étoiles
  for(const[sx,sy,sr]of[[.2,.2,.012],[.35,.12,.008],[.88,.55,.01],[.12,.5,.008],[.55,.18,.007],[.82,.82,.009],[.45,.88,.007]]){const d=Math.hypot(x-sx,y-sy);c=mix(c,[255,250,230],sm(sr,0,d)*.9+sm(sr*4,0,d)*.15);}
  // croissant de lune
  const m1=Math.hypot(x-.7,y-.28)-.13,m2=Math.hypot(x-.755,y-.235)-.115;const moon=sm(aa,-aa,Math.max(m1,-m2));c=mix(c,[255,233,168],moon);
  c=mix(c,[255,220,140],sm(.12,0,Math.max(m1,0))*.12*(1-moon));
  // traînée d'étincelles
  for(const[sx,sy,r]of[[.13,.72,.035],[.22,.86,.03],[.08,.86,.022],[.3,.95,.018]]){const s=star4(x,y,sx,sy,r*1.6);c=mix(c,[255,240,180],cl(s*3));}
  // paille du balai (quadrilatère), manche, ligature
  const ax=.33,ay=.66,bx=.84,by=.22;const dx=bx-ax,dy=by-ay,L=Math.hypot(dx,dy),tx=dx/L,ty=dy/L,nx=-ty,ny=tx;
  const pu=(x-ax)*tx+(y-ay)*ty,pv=(x-ax)*nx+(y-ay)*ny;
  if(pu<.02&&pu>-.24){const t=(-pu)/.24,hw=.035+t*.075;const e=sm(aa,-aa,Math.abs(pv)-hw)*sm(-.24-aa,-.24+aa,pu);
    const stripe=.85+.15*Math.sin(pv*180+t*6);c=mix(c,mix([236,184,80],[180,120,40],t*.6).map(v=>v*stripe),e);}
  const stick=sm(aa,-aa,segD(x,y,ax-.01*tx,ay-.01*ty,bx,by)-.022);c=mix(c,mix([196,136,70],[120,72,34],cl(pv*20+.5)),stick);
  const band=sm(aa,-aa,segD(x,y,ax-.005*tx,ay-.005*ty,ax+.035*tx,ay+.035*ty)-.03);c=mix(c,[110,52,24],band);
  return c;}
function render(N,k,file,dir=OUT){const S=3,buf=Buffer.alloc(N*N*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){let r=0,g=0,b=0;for(let sy=0;sy<S;sy++)for(let sx=0;sx<S;sx++){const c=colorAt((i+(sx+.5)/S)/N,(j+(sy+.5)/S)/N,k);r+=c[0];g+=c[1];b+=c[2];}
    const o=(j*N+i)*4;buf[o]=r/(S*S);buf[o+1]=g/(S*S);buf[o+2]=b/(S*S);buf[o+3]=255;}
  fs.writeFileSync(path.join(dir,file),png(N,N,buf));console.log(file);}
if(process.argv[2]==='app'){ // icônes de l'application Android (app-android/assets) : icône, avant-plan adaptatif (zone sûre 66/108), écran de démarrage
  const A=path.join(__dirname,'..','app-android','assets');
  render(1024,.92,'icon.png',A);render(1024,.6,'android-icon-foreground.png',A);render(512,.92,'splash-icon.png',A);
}else{render(192,.92,'icone-192.png');render(512,.92,'icone-512.png');render(512,.74,'icone-maskable-512.png');}
