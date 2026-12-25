// De la scène à l'écran : image à grande plage de lumière, bords lissés, rayons de soleil dans l'air, halos, œil qui s'habitue, rendu façon pellicule.
//   const e = new Ecran(g, q, r); e.tailles(ech); e.debut(); …dessins… ; e.lisse(); e.fin({ VP, cam, dt, communs, ombre, bruit });
// q : niveau de qualité (h, msaa, rayons, net ; direct : 1 si aucune matière ne relit l'image précédente, évite une copie quand msaa = 0) ; r : ambiance (air, oeil, ton, teinteO, teinteC, halo, net), relue à chaque image.
import * as N from './nuanceurs.js'; import { inverse } from './maths.js';
export const PLI = .5; // les fortes lumières sont repliées avant le lissage des bords, puis dépliées
export class Ecran {
  constructor(g, q, r, defs = []) { // defs : options de la dernière étape (MAL, VITESSE, NETS, GOUTTES, CASQUE, BORD : voir FINAL_F)
    this.g = g; this.gl = g.gl; this.q = q; this.r = r; this.n = 0; this.halos = []; this.cotes = []; const S = N.src, V = S(N.PLEIN_V), P = this.P = {}, met = (n, f) => { P[n] = g.prog(V, f, n); };
    if (q.rayons) met('rayons', S(N.RAYONS_F, ['PAS ' + q.rayons])); met('lisser', S(N.LISSER_F)); met('reduit1', S(N.REDUIT_F, ['PREMIER'])); met('reduit', S(N.REDUIT_F)); met('monte', S(N.MONTE_F)); met('oeil', S(N.OEIL_F)); met('final', S(N.FINAL_F, [...(q.net ? ['NET'] : []), ...(q.rayons ? ['RAYONS'] : []), ...(q.msaa ? [] : ['CONTOURS']), ...defs]));
  }
  pret() { for (const k in this.P) this.g.fini(this.P[k]); }
  // surfaces à la taille de l'écran ; ech : finesse demandée (1 = toute) ; renvoie vrai si elles ont changé
  tailles(ech) {
    const gl = this.gl, g = this.g, c = g.canvas, q = this.q, cw = c.clientWidth || 1280, ch = c.clientHeight || 720, dpr = window.devicePixelRatio || 1, h = Math.max(16, Math.round(Math.min(Math.min(cw, ch) * dpr, q.h) * ch / Math.min(cw, ch))), w = Math.round(h * cw / ch); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const W = Math.max(16, Math.round(w * ech / 8) * 8), H = Math.max(16, Math.round(h * ech / 8) * 8); if (this.sc && this.sc.w === W && this.sc.h === H) return false;
    for (const x of [this.sc, this.ms === this.sc ? null : this.ms, this.v1, this.v2, ...this.halos]) g.jette(x); this.W = W; this.H = H; this.sc = g.cible(W, H, g.HDR, { prof: 'texture' }); this.ms = q.msaa ? g.lisse(W, H, g.HDR, q.msaa) : q.direct ? this.sc : g.lisse(W, H, g.HDR, 0); if (q.rayons) { this.v1 = g.cible(W >> 2, H >> 2, gl.RGBA16F); this.v2 = g.cible(W >> 2, H >> 2, gl.RGBA16F); } this.halos = []; for (let i = 1; i < 7 && (H >> i) > 6; i++) this.halos.push(g.cible(W >> i, H >> i, g.HDR)); this.VPa = null; if (!this.oeil) this.oeil = [0, 1].map(() => g.cible(1, 1, gl.RGBA16F, { lin: false })); return true;
  }
  debut() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.f); gl.viewport(0, 0, this.W, this.H); }
  // regroupe les points de chaque pixel ; après, couleur et distance se lisent dans sc
  lisse() { const gl = this.gl, W = this.W, H = this.H; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); if (this.ms === this.sc) { gl.depthMask(false); return; } gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sc.f); gl.depthMask(true); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.depthMask(false); }
  // luminosité que l'œil vient de choisir (texture d'un point)
  get vu() { return this.oeil[this.n & 1 ? 0 : 1].t; }
  // communs(p, cam) remplit les réglages du lieu ; ombre : carte d'ombre du soleil ; saut : changement de lieu, l'œil s'adapte d'un coup
  fin({ VP, proj, cam, dt, communs, ombre, bruit, saut = false, mal = 0, vite = 0, vers = [.5, .5], nets = null, eau = 0, casque = 0, bord = null, top = () => {} }) {
    const gl = this.gl, g = this.g, P = this.P, q = this.q, r = this.r, W = this.W, H = this.H, rayons = q.rayons && ombre && r.air[0] > 0;
    top('rayons'); if (rayons) { g.plein(P.rayons, this.v1, { uProf: this.sc.z, uOmB: ombre, uBruit: bruit }, u => { communs(P.rayons, cam); gl.uniformMatrix4fv(u.uInv, false, inverse(VP)); gl.uniform4fv(u.uAir, r.air); gl.uniform4fv(u.uProj, proj); }); for (const [a, b, x, y] of [[this.v1, this.v2, 1, 0], [this.v2, this.v1, 0, 1]]) g.plein(P.lisser, b, { uT: a.t }, u => gl.uniform2f(u.uPas, x / a.w, y / a.h)); }
    // halo des hautes lumières, puis adaptation de l'œil
    top('halos'); const B = this.halos; B.forEach((b, i) => { const s = i ? B[i - 1] : this.sc; g.plein(i ? P.reduit : P.reduit1, b, { uT: s.t }, u => { gl.uniform2f(u.uPx, 1 / s.w, 1 / s.h); if (u.uPli) gl.uniform1f(u.uPli, PLI); }); }); const [oa, ob] = this.n & 1 ? this.oeil : [this.oeil[1], this.oeil[0]]; g.plein(P.oeil, ob, { uT: B[Math.min(3, B.length - 1)].t, uAv: oa.t }, u => { gl.uniform1f(u.uDt, this.n < 3 || saut ? -1 : dt); gl.uniform4fv(u.uOeil, r.oeil); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.blendColor(0, 0, 0, .55); for (let i = B.length - 1; i > 1; i--) g.plein(P.monte, B[i - 1], { uT: B[i].t }, u => { gl.uniform2f(u.uPx, 1 / B[i].w, 1 / B[i].h); gl.uniform1f(u.uK, 1); }); gl.disable(gl.BLEND);
    top('final'); g.plein(P.final, null, { uT: this.sc.t, uB: B[1].t, uV: rayons ? this.v1.t : q.rayons ? this.noir() : null, uO: ob.t, uProf: this.sc.z }, u => { gl.uniform1f(u.uPli, PLI); gl.uniform4fv(u.uProj, proj); gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform1f(u.uTemps, (this.n % 600) / 60); gl.uniform1f(u.uNet, r.net); gl.uniform1f(u.uHalo, r.halo); gl.uniform4fv(u.uTon, r.ton); gl.uniform3fv(u.uTeinteO, r.teinteO); gl.uniform3fv(u.uTeinteC, r.teinteC); if (u.uMal) gl.uniform1f(u.uMal, mal); if (u.uVite) { gl.uniform1f(u.uVite, vite); gl.uniform2fv(u.uVers, vers); } if (u.uNets) gl.uniform3fv(u.uNets, nets || [0, 0, 0, 0, 0, 0]); if (u.uEau) gl.uniform1f(u.uEau, eau); if (u.uCasque) gl.uniform1f(u.uCasque, casque); if (u.uBord) gl.uniform4fv(u.uBord, bord || [0, 0, 0, 0]); }); top(null); this.VPa = VP; this.n++;
  }
  noir() { return this.tNoir || (this.tNoir = this.g.tex({ data: new Uint8Array([0, 0, 0, 255]), width: 1, height: 1 }, { mip: false })); }
}
