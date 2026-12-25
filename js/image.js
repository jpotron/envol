// Niveaux d'image et ambiances d'Envol ; le rendu lui-même est dans moteur/ (partagé par tous les jeux).
import * as THREE from 'three';import {Pont} from '../moteur/trois.js';import {niveau,puceDe} from '../moteur/puce.js';
// h : définition la plus haute (petit côté de l'écran) ; msaa : bords lissés ; ombre, loin, mobile : cartes du soleil (proche, lointaine, personnages) ; rayons : lumière dans l'air ; decor : distance des arbres détaillés ; eau : finesse du reflet dans le lac (0 : ciel seul) ; herbe : densité
const NIVEAUX={
  leger:{h:720,msaa:0,rayons:0,net:1,direct:1,ombre:1024,loin:1024,mobile:512,aniso:2,decor:.38,eau:0,herbe:.5},
  moyen:{h:900,msaa:2,rayons:0,net:1,ombre:2048,loin:2048,mobile:1024,aniso:4,decor:.7,eau:0,herbe:.7},
  beau:{h:1000,msaa:4,rayons:8,net:1,ombre:2048,loin:2048,mobile:1024,aniso:8,decor:.85,eau:.33,herbe:1,rond:1},
  ultra:{h:1080,msaa:4,rayons:12,net:1,ombre:3072,loin:4096,mobile:2048,aniso:8,decor:1,eau:.5,herbe:1,rond:1}};
export const NOMS=Object.keys(NIVEAUX);
const lu=k=>{try{return JSON.parse(localStorage.getItem('envol_'+k));}catch(e){return null;}},ecrit=(k,v)=>{try{localStorage.setItem('envol_'+k,JSON.stringify(v));}catch(e){}};
// niveau : celui du menu, sinon d'après la puce graphique, sans dépasser celui où cet appareil a déjà peiné
const PUCE=(()=>{try{return puceDe();}catch(e){return '';}})();
export const CHOIX=(()=>{const q=new URLSearchParams(location.search).get('qualite')||lu('image');return NOMS.includes(q)?q:'auto';})();
export const NIV=CHOIX==='auto'?Math.min(niveau(PUCE),lu('plafond')??3):NOMS.indexOf(CHOIX);
export const Q={...NIVEAUX[NOMS[NIV]]};
for(const x of(new URLSearchParams(location.search).get('regl')||'').split(',')){const[a,b]=x.split(':');if(b!==undefined)Q[a]=+b;}// essais : ?regl=eau:0,rayons:0
export const choisir=q=>{ecrit('image',q==='auto'?null:q);if(q==='auto')ecrit('plafond',null);};
export const tropLourd=()=>{if(CHOIX==='auto'&&NIV>0)ecrit('plafond',NIV-1);};
// air [rayons, portée, 0, vers le soleil], oeil [clarté, mini, maxi, repère], ton [clarté, contraste, couleur, bords sombres] ; brume [force vers le soleil, hauteur où elle s'éclaircit]
export const AMBIANCES={
  jour:{air:[.00016,300,0,.62],oeil:[1,.25,2.2,.42],ton:[1,2.4,1.20,.45],teinteO:[.90,.96,1.06],teinteC:[1.02,1,.97],halo:.05,net:.2,brume:[.5,160]},
  soir:{air:[.00030,300,0,.66],oeil:[1,.3,3,.42],ton:[1,2.4,1.18,.55],teinteO:[.92,.94,1.08],teinteC:[1.05,1,.93],halo:.08,net:.2,brume:[1.1,140]},
  nuit:{air:[.00030,220,0,.5],oeil:[.7,.8,7,.45],ton:[1,2.3,1.05,.6],teinteO:[.84,.94,1.14],teinteC:[1,1,1],halo:.09,net:.15,brume:[.4,120]},
  mer:{air:[0,1,0,0],oeil:[.9,.4,3.5,.42],ton:[1,2.2,1.12,.6],teinteO:[.85,1,1.08],teinteC:[1,1,1],halo:.09,net:.15,brume:[0,0]},
  chateau:{air:[0,1,0,0],oeil:[.85,.4,5,.42],ton:[1,2.4,1.12,.6],teinteO:[.95,.96,1.05],teinteC:[1.04,1,.94],halo:.08,net:.2,brume:[0,0]}};
export const r={...AMBIANCES.jour};
export const pont=new Pont(THREE,document.getElementById('vue'),Q,r,{defs:['VITESSE','NETS'],profondeur:1500,standard:{pres:80,loin:430,mobile:26}});
// ambiance du moment ; soleil : couleur de la lumière vers le soleil
export function ambiance(n,soleil){Object.assign(r,AMBIANCES[n]);pont.brume(soleil,r.brume[0],r.brume[1]);}
