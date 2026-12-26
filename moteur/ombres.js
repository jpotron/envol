// Ombres du soleil (ou de la lune) : une grande carte pour ce qui ne bouge pas, une petite refaite à chaque image pour les personnages.
//   const o = new Ombres(g, q, r);  o.fixe(soleil, centre, rayon, profondeur, dessine);  ou  o.suit(soleil, camera, rayon, profondeur, dessine)
//   o.mobile(VP, dessine | null) ;  ou  o.mobiles([[VP, dessine], …]) : une carte très fine par personnage (corps : combien au plus, NB_CORPS dans les programmes)
//   o.lie(programme) dans les réglages de chaque programme.   dessine(VP) dessine les volumes, sans couleur.
import * as N from './nuanceurs.js'; import { mm, ortho, vue as matVue, v3 } from './maths.js';
export class Ombres {
  constructor(g, q, { petite = 1024, corps = 1, largeur = .0055, externe = false, resume = true } = {}) { // resume : vue d'ensemble uOmH, qui évite beaucoup de lectures ; inutile si le programme ne la lit pas
    this.g = g; this.gl = g.gl; const gl = g.gl, S = N.src, V = S(N.PLEIN_V), n = this.n = Math.max(1, Math.round(q.ombre / 1024)) * 1024; // toujours un multiple de 1024
    this.largeur = largeur; this.petite = petite; this.corps = corps; this.P = !resume ? null : { haut1: g.prog(V, S(N.HAUT1_F, ['PAR ' + n / 1024]), 'haut1'), haut2: g.prog(V, S(N.HAUT2_F, ['RAY ' + (q.douce ? 2 : 1)]), 'haut2') };
    this.omS = g.cible(n, n, gl.DEPTH_COMPONENT24, { prof: 'seule', lin: false }); const f = g.flottant ? gl.RG32F : gl.RG16F; if (resume) { this.omA = g.cible(1024, 1024, f, { lin: false }); this.omH = g.cible(1024, 1024, f, { lin: false }); } this.omD = g.cible(petite * corps, petite, gl.DEPTH_COMPONENT24, { prof: 'seule', lin: false });
    for (const c of [this.omS, this.omD]) { gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.drawBuffers([gl.NONE]); } this.on = 0; this.centre = null; this.VO = new Float32Array(16); this.VOd = new Float32Array(16 * corps); this.K = [1 / n, 1, 1, largeur]; // avant la première carte : aucun point n'est à l'ombre par erreur de réglage
    this.eCmp = gl.createSampler(); for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(this.eCmp, k, v);
    // externe : la carte est aussi lue par three.js, qui ne connaît pas ces réglages de lecture ; on inscrit la comparaison dans la texture, et la lecture brute passe par eLit
    this.eLit = null; if (externe) { this.eLit = gl.createSampler(); for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.NONE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(this.eLit, k, v); for (const c of [this.omS, this.omD]) { gl.bindTexture(gl.TEXTURE_2D, c.t); for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); } }
  }
  // carte du soleil en lecture brute, pour les rayons (ecran.fin)
  get brute() { return this.eLit ? [this.omS.t, this.eLit] : this.omS.t; }
  fond(c, dessine, VP, dec) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, c.w, c.h); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); if (dec) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.1, 2); } if (dessine) dessine(VP); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindVertexArray(null); }
  // carte du décor : R mètres autour du centre, Z mètres devant et derrière
  fixe(soleil, centre, R, Z, dessine) {
    const gl = this.gl, g = this.g; this.centre = centre; this.VO = mm(ortho(-R, R, -R, R, -Z, Z), matVue(centre, v3.mul(soleil, -1), [0, 1, 0])); this.K = [1 / this.n, 2 * R, 2 * Z, this.largeur]; this.fond(this.omS, dessine, this.VO, true);
    // vue d'ensemble : le plus proche et le plus loin du soleil autour de chaque case
    if (!this.P) return; gl.disable(gl.DEPTH_TEST); g.plein(g.fini(this.P.haut1), this.omA, { uT: this.brute }); g.plein(g.fini(this.P.haut2), this.omH, { uT: this.omA.t }); gl.enable(gl.DEPTH_TEST);
  }
  // grands lieux : la carte suit le joueur et n'est refaite que lorsqu'il s'est éloigné ; avance : point visé un peu devant lui ; refait : force
  suit(soleil, cam, R, Z, dessine, { pas = R * .22, refait = false } = {}) { if (!refait && this.centre && Math.hypot(cam[0] - this.vise[0], cam[1] - this.vise[1], cam[2] - this.vise[2]) < pas) return false; this.vise = [...cam]; const t = 2 * R / this.n, a = Math.abs(soleil[1]) > .999 ? [1, 0, 0] : [0, 1, 0], x = v3.nor(v3.cross(a, soleil)), y = v3.cross(soleil, x), c = [x, y, soleil].map(v => v3.dot(v, cam)); c[0] = Math.round(c[0] / t) * t; c[1] = Math.round(c[1] / t) * t; this.fixe(soleil, [0, 1, 2].map(i => x[i] * c[0] + y[i] * c[1] + soleil[i] * c[2]), R, Z, dessine); return true; }
  mobile(VP, dessine) { this.mobiles(dessine ? [[VP, dessine]] : []); }
  mobiles(L) { this.on = L.length; if (!L.length) return; this.VOd = new Float32Array(16 * this.corps); L.forEach(([VP], i) => this.VOd.set(VP, i * 16)); const n = this.petite; this.fond(this.omD, () => L.forEach(([VP, dessine], i) => { this.gl.viewport(i * n, 0, n, n); dessine(VP); }), null, false); }
  lie(p) { const gl = this.gl, g = this.g, u = p.u; if (u.uOmM) { gl.uniformMatrix4fv(u.uOmM, false, this.VO); if (u.uOmK) gl.uniform4fv(u.uOmK, this.K); g.lie(p, 'uOmS', this.omS.t, null, this.eCmp); g.lie(p, 'uOmB', this.omS.t, null, this.eLit); g.lie(p, 'uOmH', this.omH.t); } if (u.uOmN) { gl.uniformMatrix4fv(u.uOmN, false, this.VOd); gl.uniform1f(u.uOmDOn, this.on); g.lie(p, 'uOmD', this.omD.t, null, this.eCmp); } }
}
