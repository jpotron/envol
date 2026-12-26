// Pont avec three.js. Le jeu garde sa scène, ses objets et ses animations three.js ; la lumière, les ombres du soleil et l'image finale viennent du moteur commun.
//   const p = new Pont(THREE, toile, q, r, { defs, rayon, profondeur });   q : niveau de qualité (ecran.js, et ombre : taille de la carte) ; r : ambiance
//   p.renderer : le moteur de rendu three.js, déjà branché ;  p.taille(finesse) au début de chaque image
//   p.porte(objet, matiere) : cet objet fait de l'ombre au soleil ;  p.oublie() quand on change de lieu ;  p.ombre(scene, soleil, point, { refait }) à chaque image
//   p.rendu(scene, camera, { dt, soleil, couleur, … réglages d'Ecran.fin })
// Scène faite de matières toutes prêtes de three.js (MeshStandardMaterial…) : new Pont(…, { standard: { pres: 80, loin: 420, mobile: 30 } }). Elles reçoivent alors sans rien changer :
//   l'ombre du soleil (première DirectionalLight) en trois cartes : décor proche et décor lointain, refaites seulement quand on s'éloigne, et tout ce qui bouge, à chaque image ; ce qui fait de l'ombre : castShadow, comme d'habitude
//   la brume de scene.fog, plus dense près du sol et éclairée par le soleil : p.brume(soleil, couleur, force, epaisseur)
//   p.mobiles : racines des objets qui bougent ;  p.ombres(scene, soleil, point, { pres, actif }) à chaque image, à la place de p.ombre ;  p.miroir(scene, cam, hauteur) : reflet dans une eau plate (couche 2 : ce qui s'y voit, lampes comprises)
// Matières écrites à la main : finir par #include <tonemapping_fragment> (lumière repliée, voir PLI) ; pour lire l'ombre : p.uniforms dans leurs réglages, p.glsl() dans leur code, puis ombreL(point, normale, gl_FragCoord.xy, ensoleillement connu au-delà de la carte).
import { GPU } from './gpu.js'; import { Ecran, PLI } from './ecran.js'; import { Ombres } from './ombres.js'; import * as N from './nuanceurs.js'; import { ortho, mm, vue } from './maths.js';
export class Pont {
  constructor(THREE, toile, q, r, { defs = [], rayon = 160, profondeur = 1500, bruit = null, standard = null } = {}) {
    // toutes les matières, celles du jeu comme celles de three.js, écrivent la vraie lumière, repliée pour bien lisser les bords
    if (standard) this.matieres(THREE, standard, q); else THREE.ShaderChunk.tonemapping_fragment = PLIE;
    this.T = THREE; this.q = q; this.r = r; const g = this.g = new GPU(toile), gl = this.gl = g.gl; this.rayon = rayon; this.profondeur = profondeur; this.porteurs = []; this.temps = 0;
    this.e = new Ecran(g, q, r, defs); this.e.pret(); this.bruit = bruit || g.tex(nuage(), { mip: false, rep: true });
    this.uniforms = { uOmS: { value: null }, uOmH: { value: null }, uOmM: { value: new THREE.Matrix4() }, uOmK: { value: new THREE.Vector4(1, 1, 1, 0) } };
    if (q.ombre && !standard) { this.om = new Ombres(g, q, { petite: 16, externe: true }); this.cOmbre = null; }
    const R = this.renderer = new THREE.WebGLRenderer({ canvas: toile, context: gl, alpha: false, antialias: false }); R.setPixelRatio(1); R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false;
    if (this.om) { this.cOmbre = this.cadre(this.om.n, this.om.n, this.om.omS.f); this.uniforms.uOmS.value = this.confie(this.om.omS.t); this.uniforms.uOmH.value = this.confie(this.om.omH.t); this.camO = new THREE.Camera(); this.camO.matrixAutoUpdate = this.camO.matrixWorldAutoUpdate = false; this.camO.layers.set(1); this.noire = this.matiereOmbre(); }
    if (standard && q.ombre) this.troisCartes(THREE, q);
    this.vp = new THREE.Matrix4(); this.taille(1); this.propre();
  }
  // ——— matières toutes prêtes ———
  matieres(T, o, q) {
    this.std = { pres: 80, loin: 420, mobile: 30, ...o }; this.mobiles = []; const M4 = () => ({ value: new T.Matrix4() }), V4 = () => ({ value: new T.Vector4() });
    const U = this.us = { uOmP: { value: null }, uOmL: { value: null }, uOmD: { value: null }, uOmVP: M4(), uOmVL: M4(), uOmVD: M4(), uOmT: V4(), uBrV: V4(), uBrH: V4(), uBrSol: V4(), uBrCol: { value: new T.Color() } }, C = T.ShaderChunk, pont = this, om = q.ombre ? 1 : 0;
    // chaque matière reçoit ces réglages au moment où elle est préparée pour ce rendu-ci (un autre rendu, comme un aperçu, garde l'image habituelle)
    const P = T.Material.prototype, base = P.onBeforeCompile, suite = (f, m) => { const h = function (s, r) { f.call(m, s, r); if (r !== pont.renderer) return; Object.assign(s.uniforms, U); s.fragmentShader = '#define PONT\n' + s.fragmentShader; }; h.toString = () => f.toString(); return h; };
    Object.defineProperty(P, 'onBeforeCompile', { configurable: true, get() { return this._avant || (this._avant = suite(base, this)); }, set(f) { this._avant = suite(f, this); } });
    C.tonemapping_fragment = `#ifdef PONT\n#ifndef USE_FOG\n${PLIE}\n#endif\n#else\n${C.tonemapping_fragment}\n#endif`;
    C.fog_pars_fragment = `#ifdef PONT\nuniform vec4 uBrV,uBrH,uBrSol;uniform vec3 uBrCol;\n#endif\n${C.fog_pars_fragment}`;
    // brume : épaisseur traversée, avec une densité qui baisse en montant (uBrH : verticale vue de la caméra, baisse par mètre) ; vers le soleil, elle s'éclaire
    C.fog_fragment = `#ifdef PONT\n#ifdef USE_FOG\n{vec3 vd=vec3((gl_FragCoord.xy*uBrV.zw*2.-1.)*uBrV.xy,-1.);float dl=length(vd),D=vFogDepth*dl;vd/=dl;float kD=dot(vd,uBrH.xyz)*uBrH.w*D;D*=abs(kD)>1e-3?(1.-exp(-kD))/kD:1.;
#ifdef FOG_EXP2
float ff=1.-exp(-fogDensity*fogDensity*D*D);
#else
float ff=smoothstep(fogNear,fogFar,D);
#endif
float so=max(dot(vd,uBrSol.xyz),0.);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+uBrCol*uBrSol.w*(.35*pow(so,4.)+.65*pow(so,24.)),ff);${PLIE}}\n#endif\n#else\n${C.fog_fragment}\n#endif`;
    C.lights_fragment_maps = `#if !defined(FEUILLE) || !defined(PONT)\n${C.lights_fragment_maps}\n#elif defined( USE_ENVMAP )\niblIrradiance += getIBLIrradiance( geometryNormal );\n#endif`; // feuillages : pas de reflet du ciel, invisible sur une feuille et long à calculer
    if (!om) return; const t = q.rond ? `{float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853;vec2 e=vec2(cos(a),sin(a))*L*1.7;mat2 R=mat2(e.x,e.y,-e.y,e.x);r=0.;for(int i=1;i<5;i++)r+=texture(S,vec3(q.xy+R*DISQ[i],q.z));if(r>.01&&r<3.99){r+=texture(S,vec3(q.xy+R*DISQ[0],q.z));for(int i=5;i<8;i++)r+=texture(S,vec3(q.xy+R*DISQ[i],q.z));r*=.125;}else r*=.25;}` : `{float e=L*.9;r=.25*(texture(S,vec3(q.xy+vec2(e,e*.4),q.z))+texture(S,vec3(q.xy+vec2(-e*.4,e),q.z))+texture(S,vec3(q.xy+vec2(-e,-e*.4),q.z))+texture(S,vec3(q.xy+vec2(e*.4,-e),q.z)));}`;
    C.lights_pars_begin += `\n#ifdef PONT
uniform sampler2DShadow uOmP,uOmL,uOmD;uniform mat4 uOmVP,uOmVL,uOmVD;uniform vec4 uOmT;
const vec2 DISQ[8]=vec2[8](vec2(.354,0.),vec2(-.452,.414),vec2(.069,-.787),vec2(.569,.742),vec2(-.984,-.174),vec2(.888,-.522),vec2(-.314,.997),vec2(-.402,-.861));
#ifdef FEUILLE
// feuillages : une seule lecture, elles sont déjà nombreuses (material.defines.FEUILLE)
float lisO(sampler2DShadow S,vec3 q,float L){return texture(S,q);}
#else
float lisO(sampler2DShadow S,vec3 q,float L){float r;${t}return r;}
#endif
// P, N, L : vus de la caméra ; uOmT : mètres par point de chaque carte (proche, lointaine, mobile), et 1 si les cartes servent
float ombreSoleil(vec3 P,vec3 N,vec3 L){if(uOmT.w<.5)return 1.;
#ifndef FEUILLE
  if(dot(N,L)<-.25)return 0.; // dos au soleil : rien à chercher
#endif
  float d=.6+2.2*(1.-clamp(dot(N,L),0.,1.)),r=1.;vec3 q=(uOmVP*vec4(P+N*uOmT.x*d,1.)).xyz*.5+.5;vec2 b=abs(q.xy-.5);float k=q.z<1.?smoothstep(.45,.495,max(b.x,b.y)):1.;
  if(k<1.)r=lisO(uOmP,q-vec3(0.,0.,.00004),1./float(textureSize(uOmP,0).x));
  if(k>0.){q=(uOmVL*vec4(P+N*uOmT.y*d,1.)).xyz*.5+.5;b=abs(q.xy-.5);float m=max(b.x,b.y),f=1.;if(m<.498&&q.z<1.)f=mix(lisO(uOmL,q-vec3(0.,0.,.0001),1./float(textureSize(uOmL,0).x)),1.,smoothstep(.45,.498,m));r=mix(r,f,k);}
#ifndef FEUILLE
  if(uOmT.z>0.){q=(uOmVD*vec4(P+N*uOmT.z*d,1.)).xyz*.5+.5;if(all(greaterThan(q,vec3(.002)))&&all(lessThan(q,vec3(.998))))r=min(r,lisO(uOmD,q-vec3(0.,0.,.00002),1./float(textureSize(uOmD,0).x)));}
#endif
  return r;}
#endif\n`;
    const cle = 'getDirectionalLightInfo( directionalLight, directLight );'; if (!C.lights_fragment_begin.includes(cle)) console.warn('Pont : version de three.js inconnue, pas d’ombre'); C.lights_fragment_begin = C.lights_fragment_begin.replace(cle, cle + '\n\t\t#if defined( PONT ) && ( UNROLLED_LOOP_INDEX == 0 )\n\t\tif(receiveShadow&&directLight.visible)directLight.color*=ombreSoleil(geometryPosition,nonPerturbedNormal,directLight.direction);\n\t\t#ifdef FEUILLE\n\t\treflectedLight.directDiffuse+=directLight.color*material.diffuseColor*vec3(.13,.15,.05)*(.35+.65*max(-dot(nonPerturbedNormal,directLight.direction),0.));\n\t\t#endif\n\t\t#endif');
  }
  troisCartes(T, q) {
    const g = this.g, U = this.us; this.oP = new Ombres(g, q, { petite: q.mobile || 1024, externe: true, resume: false }); this.oL = new Ombres(g, { ...q, ombre: q.loin || q.ombre }, { petite: 16, externe: true, resume: false });
    for (const [k, o, c] of [['uOmP', this.oP, 'omS'], ['uOmL', this.oL, 'omS'], ['uOmD', this.oP, 'omD']]) U[k].value = this.confie(o[c].t);
    this.cP = this.cadre(this.oP.n, this.oP.n, this.oP.omS.f); this.cL = this.cadre(this.oL.n, this.oL.n, this.oL.omS.f); this.cD = this.cadre(this.oP.petite, this.oP.petite, this.oP.omD.f);
    this.camO = new T.Camera(); this.camO.matrixAutoUpdate = this.camO.matrixWorldAutoUpdate = false; this.noires = new Map(); this.pasP = 1;
  }
  // matière d'ombre d'un objet : pleine, ou percée comme son image (feuillages)
  noircit(m) { const a = Array.isArray(m) ? m[0] : m, t = a.alphaTest > 0 && (a.alphaMap || a.map) || null, k = t ? t.uuid : 0; let n = this.noires.get(k); if (n) return n;
    n = new this.T.ShaderMaterial({ uniforms: t ? { t: { value: t }, s: { value: a.alphaTest } } : {}, vertexShader: `varying vec2 vU;\n#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\nvoid main(){${t ? 'vU=uv;' : 'vU=vec2(0.);'}\n#include <begin_vertex>\n#include <morphinstance_vertex>\n#include <morphtarget_vertex>\n#include <skinbase_vertex>\n#include <skinning_vertex>\nvec4 w=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nw=instanceMatrix*w;\n#endif\ngl_Position=projectionMatrix*viewMatrix*modelMatrix*w;}`, fragmentShader: t ? 'varying vec2 vU;uniform sampler2D t;uniform float s;void main(){if(texture2D(t,vU).a<s)discard;gl_FragColor=vec4(0.);}' : 'void main(){gl_FragColor=vec4(0.);}', side: this.T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }); this.noires.set(k, n); return n; }
  // dessine dans une carte ce qui fait de l'ombre, sous ces racines ; sauf : ne pas entrer dans ces branches
  carte(scene, racines, sauf, cible, VP) {
    const R = this.renderer, L = [], va = o => { if (!o.visible || sauf && sauf.has(o)) return; if (o.isMesh && o.castShadow && o.material) L.push(o); for (const e of o.children) va(e); }; racines.forEach(va); this.propre(); const c = this.camO; c.projectionMatrix.fromArray(VP); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.layers.set(1); const av = L.map(m => m.material), fond = scene.background; scene.background = null; const nb = L.map(m => m.count); for (const m of L) { m.material = this.noircit(m.material); m.layers.enable(1); if (m.userData.tout !== undefined) m.count = m.userData.tout; } // tout : exemplaires hors de vue compris (semis.js)
    R.setRenderTarget(cible); R.render(scene, c); L.forEach((m, i) => { m.material = av[i]; m.layers.disable(1); if (nb[i] !== undefined) m.count = nb[i]; }); scene.background = fond; this.propre(); return L.length;
  }
  // point : endroit regardé ; pres : rayon de la carte proche ; joueur : centre de la carte des objets mobiles ; actif : faux dans un lieu sans soleil
  ombres(scene, soleil, point, { pres = this.std.pres, joueur = point, actif = true, lointain = true, refait = false } = {}) {
    const U = this.us, T = U.uOmT.value; if (!this.oP) return; T.w = actif ? 1 : 0; if (!actif) { this.arefaire = true; return; } const s = soleil.toArray(), p = point.toArray(), S = this.std, sauf = new Set(this.mobiles), Z = S.profondeur || this.profondeur, change = this.dernierSol && (Math.abs(this.dernierSol[0] - s[0]) + Math.abs(this.dernierSol[1] - s[1]) + Math.abs(this.dernierSol[2] - s[2]) > .002); refait = refait || this.arefaire || change; this.dernierSol = s; this.arefaire = false;
    // la carte lointaine passe d'abord ; jamais les deux dans la même image, sauf au début
    let fait = false; if (lointain) fait = this.oL.suit(s, p, S.loin, Z, VP => this.carte(scene, [scene], sauf, this.cL, VP), { refait, pas: S.loin * .3 }); this.lointain = lointain; const rp = pres !== this.rP; if (!fait || refait || !this.oP.centre) if (this.oP.suit(s, p, pres, Z, VP => this.carte(scene, [scene], sauf, this.cP, VP), { refait: refait || rp })) this.rP = pres;
    T.x = 2 * this.rP / this.oP.n; T.y = lointain ? 2 * S.loin / this.oL.n : 0;
    const j = joueur, R = S.mobile, L = this.mobiles.filter(o => o.visible && (!o.parent || o.parent.visible) && o.position.distanceTo(j) < R * 1.6); T.z = 0; if (L.length) { const n = this.oP.petite, t = 2 * R / n, a = Math.abs(s[1]) > .999 ? [1, 0, 0] : [0, 1, 0], c = j.toArray().map(v => Math.round(v / t / 4) * t * 4), VP = mm(ortho(-R, R, -R, R, -Z, Z), vue(c, s.map(v => -v), a)); this.oP.mobile(VP, V => { if (this.carte(scene, L, null, this.cD, V)) { T.z = t; this.VD = VP; } }); }
    this.propre();
  }
  // brume : couleur ajoutée vers le soleil, sa force ; epaisseur : hauteur (m) où elle a perdu les deux tiers de sa densité, 0 : la même partout
  brume(couleur, force, epaisseur = 0) { this.us.uBrCol.value.copy(couleur); this.us.uBrSol.value.w = force; this.us.uBrH.value.w = epaisseur ? 1 / epaisseur : 0; }
  // réglages qui dépendent de la caméra, avant chaque dessin
  regarde(cam, soleil, W, H) {
    if (!this.us) return; const U = this.us, T = this.T, m = this._m || (this._m = new T.Matrix4()), v = this._v || (this._v = new T.Vector3()), p = cam.projectionMatrix.elements, met = (u, VP) => { if (VP) u.value.fromArray(VP).multiply(cam.matrixWorld); }; if (this.oP) { met(U.uOmVP, this.oP.VO); if (this.lointain) met(U.uOmVL, this.oL.VO); else U.uOmVL.value.makeTranslation(9, 9, 9); met(U.uOmVD, this.VD); }
    U.uBrV.value.set(1 / p[0], 1 / p[5], 1 / W, 1 / H); m.copy(cam.matrixWorldInverse); v.set(0, 1, 0).transformDirection(m); const k = U.uBrH.value.w; U.uBrH.value.set(v.x, v.y, v.z, k); if (soleil) { v.copy(soleil).transformDirection(m); U.uBrSol.value.set(v.x, v.y, v.z, U.uBrSol.value.w); }
  }
  // reflet dans une eau plate à la hauteur y ; k : finesse ; renvoie l'image (uniforme uMir : image, uMirM : place d'un point du monde dans l'image)
  miroir(scene, cam, y, soleil, k = .5) {
    const T = this.T, R = this.renderer, W = Math.max(16, Math.round(this.e.W * k / 8) * 8), H = Math.max(16, Math.round(this.e.H * k / 8) * 8); let m = this.mir; if (!m) { m = this.mir = { cam: new T.PerspectiveCamera(), uMir: { value: null }, uMirM: { value: new T.Matrix4() }, a: new T.Vector3(), b: new T.Vector3(), r: new T.Matrix4(), p: new T.Plane(), q: new T.Vector4(), c: new T.Vector4() }; m.cam.layers.set(2); m.cam.matrixAutoUpdate = true; }
    if (!m.s || m.s.w !== W || m.s.h !== H) { if (m.s) this.g.jette(m.s); m.s = this.g.cible(W, H, this.g.HDR, { prof: 'texture' }); m.cible = this.cadre(W, H, m.s.f); m.uMir.value = this.confie(m.s.t); }
    const V = m.cam, C = cam.matrixWorld; m.a.setFromMatrixPosition(C); if (m.a.y < y + .05) return m; m.r.extractRotation(C); m.b.set(0, 0, -1).applyMatrix4(m.r).add(m.a); V.position.set(m.a.x, 2 * y - m.a.y, m.a.z); V.up.set(0, 1, 0).applyMatrix4(m.r); V.up.y *= -1; V.lookAt(m.b.x, 2 * y - m.b.y, m.b.z); V.near = cam.near; V.far = cam.far; V.updateMatrixWorld(); V.projectionMatrix.copy(cam.projectionMatrix);
    m.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(V.projectionMatrix).multiply(V.matrixWorldInverse);
    // rien de ce qui est sous l'eau : le plan de coupe avant est posé sur la surface
    m.p.setFromNormalAndCoplanarPoint(m.a.set(0, 1, 0), m.b.set(0, y - .03, 0)).applyMatrix4(V.matrixWorldInverse); const P = V.projectionMatrix.elements, c = m.c.set(m.p.normal.x, m.p.normal.y, m.p.normal.z, m.p.constant), q = m.q; q.x = (Math.sign(c.x) + P[8]) / P[0]; q.y = (Math.sign(c.y) + P[9]) / P[5]; q.z = -1; q.w = (1 + P[10]) / P[14]; c.multiplyScalar(2 / c.dot(q)); P[2] = c.x; P[6] = c.y; P[10] = c.z + 1; P[14] = c.w; V.projectionMatrixInverse.copy(V.projectionMatrix).invert();
    this.propre(); this.regarde(V, soleil, W, H); R.setRenderTarget(m.cible); R.render(scene, V); this.propre(); return m;
  }
  // three.js dessine dans une surface du moteur
  cadre(w, h, f) { const c = new this.T.WebGLRenderTarget(w, h); this.renderer.setRenderTargetFramebuffer(c, f); return c; }
  // une image du moteur, lisible par une matière three.js
  confie(t) { const x = new this.T.Texture(), p = this.renderer.properties.get(x); p.__webglTexture = t; p.__webglInit = true; return x; }
  // les deux se partagent la puce : chacun retrouve des réglages neufs
  propre() { const gl = this.gl; for (let i = 0; i < 16; i++) gl.bindSampler(i, null); gl.bindVertexArray(null); this.renderer.resetState(); }
  taille(finesse) { if (this.e.tailles(finesse)) this.c = this.cadre(this.e.W, this.e.H, this.e.ms.f); return [this.e.W, this.e.H]; }
  // matière qui ne laisse que son ombre ; vertexShader : pour les objets dont la forme est calculée par la puce
  matiereOmbre(o = {}) { const T = this.T; return new T.ShaderMaterial({ vertexShader: 'void main(){vec4 w=modelMatrix*vec4(position,1.);\n#ifdef USE_INSTANCING\nw=modelMatrix*instanceMatrix*vec4(position,1.);\n#endif\ngl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'void main(){gl_FragColor=vec4(0.);}', side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.1, polygonOffsetUnits: 2, ...o }); }
  porte(m, matiere) { if (!this.om) return; m.layers.enable(1); m.userData.ombre = matiere || this.noire; this.porteurs.push(m); }
  oublie() { this.porteurs.length = 0; this.arefaire = true; }
  // carte du soleil autour du point donné, refaite seulement quand il s'est assez éloigné
  ombre(scene, soleil, point, { refait = false } = {}) {
    if (!this.om) return false; const R = this.renderer, fait = this.om.suit(soleil.toArray(), point.toArray(), this.rayon, this.profondeur, VP => {
      this.propre(); this.camO.projectionMatrix.fromArray(VP); const L = this.porteurs, av = L.map(m => m.material), auto = R.shadowMap.autoUpdate; L.forEach(m => { m.material = m.userData.ombre; }); R.shadowMap.autoUpdate = false; const fond = scene.background; scene.background = null; R.setRenderTarget(this.cOmbre); R.render(scene, this.camO); L.forEach((m, i) => { m.material = av[i]; }); R.shadowMap.autoUpdate = auto; scene.background = fond; this.propre();
    }, { refait: refait || this.arefaire }); this.arefaire = false; if (fait) { this.uniforms.uOmM.value.fromArray(this.om.VO); this.uniforms.uOmK.value.fromArray(this.om.K); this.propre(); } return fait;
  }
  // code à mettre dans une matière pour lire l'ombre ; sol : nom de la direction du soleil dans cette matière
  glsl(sol = 'uSol', { biais = .00012, decale = 10 } = {}) { return this.om ? `#define OMBRE\n#define ${this.q.rond ? 'ROND' : 'QUATRE'}\n#define BIAIS_FIXE ${biais.toFixed(7)}\n#define DECALE ${decale.toFixed(2)}\n${sol === 'uSol' ? '' : '#define uSol ' + sol + '\n'}float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n${N.OMBRES}\n` : ''; }
  async compile(scene, cam) { this.renderer.setRenderTarget(this.c); try { await this.renderer.compileAsync(scene, cam); } catch (e) { } this.propre(); }
  // prépare à l'avance, sans bloquer, les programmes et les images de ces objets (visibles ou non) : aucun gel quand ils apparaissent. Les lumières comptées sont celles visibles dans la scène à cet instant ; avec(f) : met la scène dans l'état voulu, appelle f, remet tout en place
  async prepare(objets, scene, cam, avec = f => f()) {
    const R = this.renderer, T = new Set(), vu = new Set(), o = { traverse: f => objets.forEach(x => x.traverse(f)), traverseVisible() { } }; let p; avec(() => { R.setRenderTarget(this.c); try { p = R.compileAsync(o, cam, scene); } catch (e) { console.warn('Pont.prepare', e); } this.propre(); }); await p;
    const image = t => { if (t && t.isTexture && !t.isRenderTargetTexture && t.version > 0 && t.image && !R.properties.get(t).__webglTexture) T.add(t); }; o.traverse(x => { for (const m of [x.material, x.customDepthMaterial].flat()) if (m && !vu.has(m)) { vu.add(m); for (const k in m) image(m[k]); if (m.uniforms) for (const k in m.uniforms) image(m.uniforms[k].value); } });
    let t = performance.now(); for (const x of T) { try { this.propre(); R.initTexture(x); this.propre(); } catch (e) { } if (performance.now() - t > 12) { await new Promise(f => setTimeout(f)); t = performance.now(); } }
    // un premier dessin de tout, hors de vue compris : les formes partent sur la puce maintenant et non en plein jeu
    avec(() => { const g = new Set(objets), E = [], V = scene.children.filter(x => !g.has(x) && !x.isLight && x.visible); V.forEach(x => { x.visible = false; }); o.traverse(x => { E.push([x, x.visible, x.frustumCulled]); x.visible = true; x.frustumCulled = false; }); try { this.propre(); R.setRenderTarget(this.c); R.render(scene, cam); } catch (e) { console.warn('Pont.prepare', e); } E.forEach(([x, v, f]) => { x.visible = v; x.frustumCulled = f; }); V.forEach(x => { x.visible = true; }); this.propre(); });
  }
  rendu(scene, cam, o = {}) {
    const R = this.renderer, dt = o.dt ?? 1 / 60; this.temps = (this.temps + dt) % 600; cam.updateMatrixWorld(); this.regarde(cam, o.soleil, this.e.W, this.e.H); R.setRenderTarget(this.c); R.render(scene, cam); this.propre(); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const p = cam.projectionMatrix.elements, q = cam.matrixWorld.elements, s = o.soleil, k = o.couleur || [1, 1, 1], om = this.oL && this.us.uOmT.value.w ? this.lointain ? this.oL : this.oP : this.om;
    this.e.lisse(); this.e.fin({ ...o, dt, VP: this.vp.elements, proj: [-p[14], p[10], 0, 0], cam: [q[12], q[13], q[14]], ombre: om && s && o.rayons !== false ? om.brute : null, bruit: this.bruit, communs: (P, c) => { const u = P.u, gl = this.gl; gl.uniform3fv(u.uCam, c); gl.uniform3f(u.uSol, s.x, s.y, s.z); gl.uniform3fv(u.uSolC, k); if (u.uTemps) gl.uniform1f(u.uTemps, this.temps); gl.uniformMatrix4fv(u.uOmM, false, om.VO); } }); this.propre();
  }
  // reflets : la scène vue de ce point, dans toutes les directions
  environnement(scene, point, { taille = 256, loin = 19000, flou = 0 } = {}) {
    const T = this.T, R = this.renderer, a = new T.WebGLCubeRenderTarget(taille, { type: T.HalfFloatType }), b = new T.WebGLCubeRenderTarget(taille, { type: T.HalfFloatType }), c = new T.CubeCamera(.5, loin, a); c.position.copy(point); const om = R.shadowMap.enabled; R.shadowMap.enabled = false; c.update(R, scene); R.shadowMap.enabled = om;
    // on déplie la lumière avant d'en faire des reflets
    const s = new T.Scene(), g = new T.BoxGeometry(2, 2, 2), m = new T.ShaderMaterial({ side: T.BackSide, depthTest: false, uniforms: { t: { value: a.texture } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform samplerCube t;void main(){vec3 c=textureCube(t,vec3(-d.x,d.yz)).rgb;gl_FragColor=vec4(min(c/max(1.-${PLI}*max(c.r,max(c.g,c.b)),.03),vec3(30.)),1.);}` }); const o = new T.Mesh(g, m); o.frustumCulled = false; s.add(o); new T.CubeCamera(.1, 10, b).update(R, s);
    const pm = new T.PMREMGenerator(R), e = pm.fromCubemap(b.texture).texture; a.dispose(); b.dispose(); g.dispose(); m.dispose(); pm.dispose(); this.propre(); return e;
  }
}
const PLIE = `gl_FragColor.rgb=max(gl_FragColor.rgb,0.);gl_FragColor.rgb/=1.+${PLI}*max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b));`;
// petit nuage répétable : l'air n'est jamais tout à fait uniforme
function nuage(n = 64) { const d = new Uint8Array(n * n * 4), h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, a = .5; for (let f = 4; f <= 16; f *= 2) { const X = x / n * f, Y = y / n * f, i = X | 0, j = Y | 0, u = (X - i) ** 2 * (3 - 2 * (X - i)), w = (Y - j) ** 2 * (3 - 2 * (Y - j)), p = (A, B) => h((i + A) % f, (j + B) % f, f); v += a * ((p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - w) + (p(0, 1) * (1 - u) + p(1, 1) * u) * w); a *= .5; } const q = (y * n + x) * 4; d[q] = d[q + 1] = d[q + 2] = v * 290; d[q + 3] = 255; } return { data: d, width: n, height: n }; }
