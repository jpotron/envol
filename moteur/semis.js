// Grands décors avec three.js : ne dessiner que ce que la caméra voit, finement de près et simplement au loin.
//   const s = new Semis(THREE, scene, matiere, matrices, couleurs | null, [{ geo, loin: 90 }, { geo: plusSimple, loin: 1e9 }]);  s.maj(camera) à chaque image ;  s.montre(i, faux) cache un exemplaire (remplacé par un modèle détaillé)
//   trie(THREE, camera, groupes) : range d'abord les exemplaires visibles de modèles détaillés ; les autres ne servent qu'aux ombres (voir userData.tout dans trois.js)
//   tuiles(THREE, objet, n) : découpe un grand terrain en n × n morceaux
export const COUCHE_OMBRE = 5; // couche des objets qui ne servent qu'aux ombres et aux reflets : la caméra du jeu ne la regarde pas
const cadre = (THREE => { let f, m; return cam => { f ||= new THREE.Frustum(); m ||= new THREE.Matrix4(); return f.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).planes; }; });
// la caméra a-t-elle assez bougé pour refaire le tri ?
class Veille { constructor() { this.a = null; } bouge(cam) { const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements[5], a = this.a; if (a && a[8] * e[8] + a[9] * e[9] + a[10] * e[10] > .9998 && Math.hypot(a[12] - e[12], a[13] - e[13], a[14] - e[14]) < 1.5 && Math.abs(a[16] - p) < .02) return false; this.a = [...e, p]; return true; } }
export class Semis {
  constructor(THREE, parent, matiere, M, C, niveaux, { ombre = true } = {}) {
    const n = this.n = M.length; this.T = THREE; this.plans = cadre(THREE); this.veille = new Veille(); this.sale = true; this.base = new Float32Array(n * 16); this.col = C ? new Float32Array(n * 3) : null; this.cache = new Uint8Array(n); this.c = new Float32Array(n * 4); niveaux[0].geo.computeBoundingSphere(); const b = niveaux[0].geo.boundingSphere, v = new THREE.Vector3();
    M.forEach((m, i) => { m.toArray(this.base, i * 16); if (C) C[i].toArray(this.col, i * 3); v.copy(b.center).applyMatrix4(m); this.c.set([v.x, v.y, v.z, b.radius * m.getMaxScaleOnAxis()], i * 4); });
    const f = (geo, k) => { const o = new THREE.InstancedMesh(geo, matiere, k); if (C) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(k * 3), 3); o.frustumCulled = false; o.matrixAutoUpdate = false; parent.add(o); return o; };
    this.L = niveaux.map(l => { const o = f(l.geo, n); o.receiveShadow = true; o.count = 0; o.userData.loin = l.loin ?? 1e9; return o; });
    const p = this.plein = f(niveaux.at(-1).geo, n); p.instanceMatrix.array.set(this.base); if (C) p.instanceColor.array.set(this.col); p.castShadow = ombre; p.receiveShadow = true; p.layers.set(COUCHE_OMBRE);
  }
  montre(i, vu) { if (this.cache[i] === (vu ? 0 : 1)) return; this.cache[i] = vu ? 0 : 1; const a = this.plein.instanceMatrix.array; if (vu) a.set(this.base.subarray(i * 16, i * 16 + 16), i * 16); else a.fill(0, i * 16, i * 16 + 16); this.plein.instanceMatrix.needsUpdate = true; this.sale = true; }
  maj(cam) {
    if (!this.veille.bouge(cam) && !this.sale) return; this.sale = false; const P = this.plans(cam), c = this.c, e = cam.matrixWorld.elements, L = this.L, k = L.map(() => 0);
    for (let i = 0; i < this.n; i++) { if (this.cache[i]) continue; const x = c[i * 4], y = c[i * 4 + 1], z = c[i * 4 + 2], d = Math.hypot(x - e[12], y - e[13], z - e[14]), r = c[i * 4 + 3] + 2 + d * .02; let vu = true; for (let j = 0; j < 5; j++) { const p = P[j]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) { vu = false; break; } } if (!vu) continue; let l = 0; while (l < L.length - 1 && d > L[l].userData.loin) l++; const o = L[l], q = k[l]++; o.instanceMatrix.array.set(this.base.subarray(i * 16, i * 16 + 16), q * 16); if (this.col) o.instanceColor.array.set(this.col.subarray(i * 3, i * 3 + 3), q * 3); }
    L.forEach((o, l) => { o.count = k[l]; o.visible = k[l] > 0; if (!k[l]) return; for (const [a, s] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, k[l] * s); a.needsUpdate = true; } });
  }
}
// groupes : [{ meshes: [InstancedMesh…], M: [[Matrix4 par mesh]…], C: Float32Array (centre et rayon) , n }] ; les exemplaires visibles passent devant
export class Tri {
  constructor(THREE) { this.plans = cadre(THREE); this.veille = new Veille(); }
  maj(cam, groupes, force) { if (!this.veille.bouge(cam) && !force) return; const P = this.plans(cam), e = cam.matrixWorld.elements;
    for (const g of groupes) { const vus = [], non = []; for (let i = 0; i < g.n; i++) { const x = g.C[i * 4], y = g.C[i * 4 + 1], z = g.C[i * 4 + 2], r = g.C[i * 4 + 3] + 1 + .02 * Math.hypot(x - e[12], y - e[13], z - e[14]); let vu = true; for (let j = 0; j < 5; j++) { const p = P[j]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) { vu = false; break; } } (vu ? vus : non).push(i); }
      const T = vus.concat(non); g.meshes.forEach((m, k) => { const A = m.instanceMatrix.array, S = g.M[k]; T.forEach((i, j) => A.set(S.subarray(i * 16, i * 16 + 16), j * 16)); m.count = vus.length; m.userData.tout = g.n; m.visible = g.n > 0; if (g.n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, g.n * 16); m.instanceMatrix.needsUpdate = true; } }); } }
}
export function tuiles(THREE, objet, n) {
  const g = objet.geometry, p = g.attributes.position, ix = g.index.array; g.computeBoundingBox(); const b = g.boundingBox, X = b.max.x - b.min.x, Z = b.max.z - b.min.z, L = Array.from({ length: n * n }, () => []), G = new THREE.Group(), v = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i], x = p.getX(a) - b.min.x, z = p.getZ(a) - b.min.z; L[Math.min(n - 1, x / X * n | 0) + n * Math.min(n - 1, z / Z * n | 0)].push(a, ix[i + 1], ix[i + 2]); }
  for (const l of L) { if (!l.length) continue; const t = new THREE.BufferGeometry(); for (const k in g.attributes) t.setAttribute(k, g.attributes[k]); t.setIndex(p.count > 65535 ? new THREE.Uint32BufferAttribute(l, 1) : new THREE.Uint16BufferAttribute(l, 1)); const q = new THREE.Box3(); for (const i of l) q.expandByPoint(v.fromBufferAttribute(p, i)); t.boundingBox = q; t.boundingSphere = q.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(t, objet.material); m.receiveShadow = objet.receiveShadow; m.castShadow = objet.castShadow; G.add(m); }
  G.position.copy(objet.position); return G;
}
