// Prend la photo du logo dans le jeu lui-même (page carrée ouverte avec ?test&qualite=ultra) :
//   const l=await import('./outils/logo.js');await l.pret();return l.trois()   → trois images PNG (textes « data: »), à passer ensuite à outils/logo.py
// a : angle autour du balai, r : distance, h : hauteur de l'œil, vx, vy : décalage du sujet dans l'image, fov ; lune : [droite, haut, taille]
import { pret as pretJeu } from './planche.js';
const ev = c => window.__envol.ev(c);
let scene3;
export async function pret() { await pretJeu(); ev('mode=2;applyMode()'); scene3 = ev('(' + fabrique + ')')(); await new Promise(r => setTimeout(r, 1500)); }
export const photo = o => scene3(o);
// les trois photos du logo : serrée (icône), moyenne (icône découpée en rond), large (avant-plan Android)
export const trois = () => ({ serree: photo(), moyenne: photo({ r: 4.9, lune: [.02, .14, .64] }), large: photo({ r: 6.6, lune: [.02, .1, .5], vy: -.04 }) });

// ce texte est exécuté à l'intérieur du jeu : il voit THREE, scene, camera, makeRealHuman…
function fabrique() {
  let g0 = 11; const al = () => (g0 = (g0 * 16807) % 2147483647) / 2147483647;
  const S = scene, G = new THREE.Group(); G.rotation.order = 'YXZ'; S.add(G);
  // --- balai : manche courbe et brins de paille un par un
  const manche = new THREE.CatmullRomCurve3([V(0, .02, -.72), V(0, -.015, -.2), V(0, .0, .4), V(0, .06, 1.0), V(.02, .05, 1.28), V(.03, .1, 1.5)]);
  const bois = canvasTex(128, 1024, (g, w, h) => { g.fillStyle = '#7d4c26'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { const x = al() * w, l = 25 + al() * 75 | 0; g.strokeStyle = `rgba(${l + 45},${l},${l * .4 | 0},.38)`; g.lineWidth = .6 + al() * 2.2; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 64) g.lineTo(x + Math.sin(y * .012 + i) * 5, y); g.stroke(); } for (let i = 0; i < 7; i++) { const x = al() * w, y = al() * h; for (let k = 6; k > 0; k--) { g.strokeStyle = `rgba(50,26,10,${.7 - k * .08})`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, y, k * 2.2, k * 5, 0, 0, 7); g.stroke(); } } });
  bois.rotation = Math.PI / 2; bois.wrapS = bois.wrapT = THREE.RepeatWrapping;
  const tube = new THREE.TubeGeometry(manche, 90, .036, 14); { const p = tube.attributes.position, c = V(); for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 15) / 90; manche.getPointAt(k, c); const f = 1.12 - .32 * k + .05 * Math.sin(k * 31) + (k > .985 ? -.5 * (k - .985) / .015 : 0); p.setXYZ(i, c.x + (p.getX(i) - c.x) * f, c.y + (p.getY(i) - c.y) * f, c.z + (p.getZ(i) - c.z) * f); } tube.computeVertexNormals(); }
  addTo(G, tube, M(0xffffff, { map: bois, roughness: .42 }), 0, 0, 0);
  const brins = [], tint = new THREE.Color();
  for (let i = 0; i < 620; i++) {
    const a = al() * 6.283, q = Math.sqrt(al()), L = 1.02 + al() * .34 - q * .16, R = .235 * q, tw = (al() - .5) * .5, pts = [];
    for (let k = 0; k <= 5; k++) { const t = k / 5, e = Math.sin(Math.min(1, t * 1.35) * Math.PI * .5), rr = .02 + .03 * q + (R - .02) * e * (1 - .2 * t * t); const b = a + tw * t; pts.push(V(Math.cos(b) * rr + (al() - .5) * .018 * t, Math.sin(b) * rr * .92 + .03 * t * t + (al() - .5) * .018 * t, -.62 - t * L)); }
    const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 7, .0062 + al() * .003, 4), n = t.attributes.position.count, c = new Float32Array(n * 3);
    tint.setHSL(.1 + al() * .025, .55 + al() * .2, .36 + al() * .26); for (let k = 0; k < n; k++) { const f = .55 + .55 * Math.floor(k / 5) / 7; c[k * 3] = tint.r * f; c[k * 3 + 1] = tint.g * f; c[k * 3 + 2] = tint.b * f; } t.setAttribute('color', new THREE.BufferAttribute(c, 3)); brins.push(t);
  }
  addTo(G, mergeGeometries(brins), M(0xffffff, { vertexColors: true, roughness: .8 }), 0, 0, 0);
  const or = M(0xe0ac48, { metalness: .85, roughness: .28 }), cuir = M(0x3a2012, { roughness: .7 });
  addTo(G, new THREE.CylinderGeometry(.062, .056, .17, 20).rotateX(Math.PI / 2), cuir, 0, .015, -.66);
  for (const [z, r] of [[-.58, .058], [-.66, .064], [-.74, .068]]) addTo(G, new THREE.TorusGeometry(r, .011, 8, 28), or, 0, .015, z);
  // --- personnage inventé pour l'appli : une voltigeuse à capuche
  const h = makeRealHuman({ f: 1, hood: 1, noCloak: 1, robe: 0xa892ff, skin: 0xe8b890, hair: 0x2a1610 });
  h.head.children.filter(c => c.material && c.material.isMeshBasicMaterial).forEach(c => c.removeFromParent()); G.add(h.g);
  h.root.traverse(m => { if (m.isSkinnedMesh && m.geometry.boundingBox && /Regular/.test(m.material.name) && m.geometry.boundingBox.max.y - m.geometry.boundingBox.min.y < .5) { const g = m.geometry = m.geometry.clone(), b = new THREE.Box3(), p = g.attributes.position = g.attributes.position.clone(), c = m.geometry.boundingBox || b; const o = c.getCenter(V()), t = c.max.y - o.y; for (let i = 0; i < p.count; i++) { const y = p.getY(i) - o.y, k = smooth(.12, .75, y / t) * .1, a = smooth(.02, -.06, p.getZ(i) - o.z) * .06, f = 1 - Math.max(k, y > -t * .4 ? a : 0); p.setXYZ(i, o.x + (p.getX(i) - o.x) * f, o.y + y * f, o.z + (p.getZ(i) - o.z) * f); } } });
  // cheveux longs sous la capuche, et capuche assortie à la cape
  { const os = {}; let corps = null; h.root.traverse(m => { if (m.isBone) os[m.name] = m; if (m.isSkinnedMesh) { corps = corps || m; if (/Hood/.test(m.name)) { m.material = m.material.clone(); m.material.map = null; m.material.color.set(0x7430b4); m.material.roughness = .7; } } });
    charSrc.Hair_Long.scene.traverse(m => { if (!m.isSkinnedMesh) return; const mt = m.material.clone(); mt.map = null; mt.color.set(0x8a3414); mt.roughness = .5; mt.side = THREE.DoubleSide; const g = m.geometry.clone(), p = g.attributes.position = g.attributes.position.clone(); g.computeBoundingBox(); const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, tete = corps && charSrc.headFemale.find(x => x.kind === 'head').geo.boundingBox.getCenter(V()); for (let i = 0; i < p.count; i++) { const x = p.getX(i) - tete.x, y = p.getY(i) - tete.y, z = p.getZ(i) - tete.z, k = 1 - .09 * smooth(-.04, .1, y) - .10 * smooth(.02, -.08, z); p.setXYZ(i, tete.x + x * k, tete.y + (y > 0 ? y * k : y), tete.z + z * (z < 0 ? k : 1)); } g.computeVertexNormals();
      const sm = new THREE.SkinnedMesh(g, mt); sm.bind(new THREE.Skeleton(m.skeleton.bones.map(b => os[b.name]), m.skeleton.boneInverses), m.bindMatrix); sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false; (h.root.getObjectByName('Armature') || h.root).add(sm); }); }
  const B = {}; h.root.traverse(b => { if (b.isBone) B[b.name.toLowerCase()] = b; });
  h.anim.play('Sitting_Idle_Loop', 0); h.anim.mixer.update(.01);
  const wp = b => b.getWorldPosition(V()), wq = b => b.getWorldQuaternion(new THREE.Quaternion());
  const tourne = (b, q) => { const p = wq(b.parent).invert(); b.quaternion.copy(p.multiply(q).multiply(wq(b))); b.updateMatrixWorld(true); };
  const vise1 = (b, e, c) => tourne(b, new THREE.Quaternion().setFromUnitVectors(wp(e).sub(wp(b)).normalize(), c.clone().sub(wp(b)).normalize()));
  const axe = (b, x, y, z, a) => tourne(b, new THREE.Quaternion().setFromAxisAngle(V(x, y, z), a));
  const plie = (a, b, c, but, pole) => { const A = wp(a), l1 = A.distanceTo(wp(b)), l2 = wp(b).distanceTo(wp(c)), d = but.clone().sub(A), D = Math.min(d.length(), (l1 + l2) * .995); d.normalize(); const k = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)), n = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); vise1(a, b, A.clone().addScaledVector(d, Math.cos(k) * l1).addScaledVector(n, Math.sin(k) * l1)); vise1(b, c, but); };
  // main refermée sur le manche : c'est le point du manche saisi, sens = 1 pour la gauche, -1 pour la droite (repère du balai)
  const DOIGTS = ['index', 'middle', 'ring', 'pinky'], repos = {};
  const saisit = (co, z, sens, up, low, main) => {
    const M3 = G.matrixWorld, dir = (x, y, z) => V(x, y, z).transformDirection(M3), axeM = manche.getTangentAt(clamp((z + .72) / 2.2, 0, 1)), c = manche.getPointAt(clamp((z + .72) / 2.2, 0, 1)).applyMatrix4(M3);
    const d = dir(-sens * .12, -.80, .55).normalize(), n0 = dir(-sens, -.05, 0), n = n0.addScaledVector(d, -n0.dot(d)).normalize(), but = c.clone().addScaledVector(n, -.05).addScaledVector(d, -.085);
    plie(up, low, main, but, dir(sens * .8, -.5, -.35)); const X = (x, y) => new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)), base = () => { const e = wp(B['middle_01_' + co]).sub(wp(main)).normalize(), p = wp(B['pinky_01_' + co]).sub(wp(B['index_01_' + co])); p.addScaledVector(e, -p.dot(e)).normalize(); return X(e, p); };
    const a2 = V().crossVectors(d, n).multiplyScalar(sens < 0 ? -1 : 1).normalize(); tourne(main, new THREE.Quaternion().setFromRotationMatrix(X(d, a2).multiply(base().transpose())));
    const ax = V().crossVectors(d, n).normalize(); for (const f of DOIGTS) ['01', '02', '03'].forEach((k, i) => { const b = B[f + '_' + k + '_' + co]; if (b) { repos[b.name] ||= b.quaternion.clone(); b.quaternion.copy(repos[b.name]); b.updateMatrixWorld(true); tourne(b, new THREE.Quaternion().setFromAxisAngle(ax, [1.15, 1.25, .7][i])); } });
    ['01', '02', '03'].forEach((k, i) => { const b = B['thumb_' + k + '_' + co]; if (b) { repos[b.name] ||= b.quaternion.clone(); b.quaternion.copy(repos[b.name]); b.updateMatrixWorld(true); tourne(b, new THREE.Quaternion().setFromAxisAngle(ax, [.35, .4, .4][i])); } }); };
  G.updateMatrixWorld(true);
  { const p = wp(B.pelvis); h.g.position.add(V(-p.x, .115 - p.y, -.2 - p.z)); G.updateMatrixWorld(true); }
  axe(B.pelvis, 1, 0, 0, .55); axe(B.spine_01, 1, 0, 0, .16); axe(B.spine_02, 1, 0, 0, .14); axe(B.spine_03, 1, 0, 0, .1);
  // --- cape : une nappe ondulée qui part des épaules
  const NX = 28, NY = 44, cape = new THREE.PlaneGeometry(1, 1, NX, NY), cp = cape.attributes.position;
  const mCape = M(0x9540d8, { side: THREE.DoubleSide, roughness: .62, emissive: 0x5c1690, emissiveIntensity: .6 }), capeM = addTo(G, cape, mCape, 0, 0, 0);
  const tissu = q => {
    const loc = b => wp(b).sub(G.position), el = loc(B.upperarm_l), er = loc(B.upperarm_r), cou = loc(B.neck_01), n = (NX + 1) * (NY + 1), P = new Float32Array(n * 3), O = new Float32Array(n * 3), LG = q.cape[0], W0 = Math.abs(el.x - er.x) * .5 + .05;
    const boules = [[loc(B.spine_01), .17], [loc(B.spine_02), .18], [loc(B.spine_03), .19], [loc(B.pelvis), .2], [el, .1], [er, .1], [loc(B.lowerarm_l), .07], [loc(B.lowerarm_r), .07]];
    const rep = (i, j) => { const u = i / NX * 2 - 1, t = j / NY; return [u * (W0 + (q.cape[1] - W0) * t), t * LG]; };
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const k = (j * (NX + 1) + i) * 3, [x, l] = rep(i, j), u = i / NX * 2 - 1; const y0 = cou.y + .05 - .1 * u * u, z0 = cou.z - .1 + .1 * u * u; P[k] = O[k] = x + (al() - .5) * .01; P[k + 1] = O[k + 1] = y0 + (j ? .03 : 0) + (al() - .5) * .01; P[k + 2] = O[k + 2] = z0 - l; }
    const F = []; const lien = (a, b, c) => { const A = rep(a % (NX + 1), a / (NX + 1) | 0), C = rep(b % (NX + 1), b / (NX + 1) | 0); F.push([a * 3, b * 3, Math.hypot(A[0] - C[0], A[1] - C[1]) * (c || 1)]); };
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const a = j * (NX + 1) + i; if (i < NX) lien(a, a + 1); if (j < NY) lien(a, a + NX + 1); if (i < NX && j < NY) { lien(a, a + NX + 2); lien(a + 1, a + NX + 1); } if (j < NY - 1) lien(a, a + 2 * NX + 2); }
    const fixe = NX + 1, dt = 1 / 90, v = V();
    for (let p = 0; p < q.pas; p++) { const T = p * dt;
      for (let i = fixe; i < n; i++) { const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2]; const s1 = Math.sin(x * 5 + T * 5 + z * 2.2), s2 = Math.sin(z * 4.2 + T * 8), s3 = Math.sin(x * 9 - z * 3 + T * 6.5); const ax = s3 * 6 + ((i % (NX + 1)) / NX * 2 - 1) * q.large, ay = q.vent[1] + s2 * 9 + s1 * 6 - 5, az = q.vent[2] + s1 * 5; for (const [c, w] of [[0, ax], [1, ay], [2, az]]) { const o = P[k + c]; P[k + c] += (o - O[k + c]) * .965 + w * dt * dt; O[k + c] = o; } }
      for (let r = 0; r < 14; r++) { for (const [a, b, l] of F) { const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, A = a < fixe * 3 ? 0 : 1, C = b < fixe * 3 ? 0 : 1; if (!(A + C)) continue; const e = (d - l) / d / (A + C); P[a] += dx * e * A; P[a + 1] += dy * e * A; P[a + 2] += dz * e * A; P[b] -= dx * e * C; P[b + 1] -= dy * e * C; P[b + 2] -= dz * e * C; }
        for (let i = fixe; i < n; i++) for (const [c, R] of boules) { const k = i * 3, dx = P[k] - c.x, dy = P[k + 1] - c.y, dz = P[k + 2] - c.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < R) { const f = R / d; P[k] = c.x + dx * f; P[k + 1] = c.y + dy * f; P[k + 2] = c.z + dz * f; } } } }
    for (let i = 0; i < n; i++) cp.setXYZ(i, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); };
  // --- lune détaillée
  const lune = canvasTex(1024, 1024, (g) => { const gr = g.createRadialGradient(470, 450, 60, 512, 512, 500); gr.addColorStop(0, '#fffbe6'); gr.addColorStop(.75, '#ffeebb'); gr.addColorStop(1, '#f1cf86'); g.fillStyle = gr; g.beginPath(); g.arc(512, 512, 500, 0, 7); g.fill(); g.globalCompositeOperation = 'source-atop';
    g.filter = 'blur(26px)'; for (const [x, y, r, o] of [[360, 330, 120, .42], [500, 260, 90, .3], [640, 350, 105, .36], [690, 480, 80, .3], [300, 520, 130, .34], [420, 660, 95, .22], [780, 610, 60, .24], [560, 480, 60, .16]]) { g.fillStyle = `rgba(176,140,84,${o})`; g.beginPath(); g.ellipse(x, y, r * 1.15, r * .85, al() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 130; i++) { const r = 4 + al() * al() * 42, x = al() * 1024, y = al() * 1024; g.filter = `blur(${1 + r * .06}px)`; g.fillStyle = 'rgba(150,115,66,.26)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,252,232,.5)'; g.lineWidth = 1 + r * .1; g.beginPath(); g.arc(x, y, r, 2.4, 5.2); g.stroke(); } g.filter = 'none'; });
  const L = new THREE.Sprite(new THREE.SpriteMaterial({ map: lune, fog: false, depthWrite: false })); L.renderOrder = -7; S.add(L);
  const H = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true })); H.renderOrder = -8; S.add(H);
  // --- éclairage d'appoint et étincelles
  const cle = new THREE.SpotLight(0xffd9a8, 1, 15, .5, .6, 0), contre = new THREE.SpotLight(0xffe2a0, 1, 15, .5, .6, 0), bleu = new THREE.SpotLight(0xb4a0ff, 1, 15, .5, .6, 0); S.add(cle, cle.target, contre, contre.target, bleu, bleu.target);
  const etoile = canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.18, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'lighter'; for (const [w, h] of [[62, 2.6], [2.6, 62]]) { g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.moveTo(64 - w, 64); g.quadraticCurveTo(64, 64, 64, 64 - h); g.quadraticCurveTo(64, 64, 64 + w, 64); g.quadraticCurveTo(64, 64, 64, 64 + h); g.quadraticCurveTo(64, 64, 64 - w, 64); g.fill(); g.fillRect(64 - w * .7, 64 - Math.min(h, 1.2) , w * 1.4, Math.min(h, 1.2) * 2); g.fillRect(64 - 1.2, 64 - Math.min(62, h), 2.4, Math.min(62, h) * 2); } });
  const etin = []; for (let i = 0; i < 90; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: etoile, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true })); const t = al(); s.userData = { t, a: al() * 6.28, r: al(), k: al() }; G.add(s); etin.push(s); }
  return (o = {}) => {
    const q = { x: -10, y: 151, z: 300, cap: .7, monte: -.42, roule: .3, a: -.6, h: -1, r: 3.9, fov: 34, vx: .05, vy: -.1, lune: [.02, .16, .74], halo: 2, lueur: [.30, .24, .42], eclat: [3.4, 2.8, 1.8], cle: 4.5, contre: 9, bleu: 5, regard: -.55, cape: [1.45, 1.0], pas: 190, vent: [0, 12.5, -18], large: 16, mains: [.42, .66], etin: 1, vue: [0, 0], ...o };
    player.g.visible = false; for (const f of flyers) f.r.g.visible = f.L.s.visible = false; arrow.visible = arrow2.visible = reticle.visible = false; for (const l of labels) l.s.visible = false; for (const l of lanterns) l.visible !== undefined && (l.visible = false); for (const p of [...smokePool, ...sparkPool]) p.s.visible = false; if (q.sansAnneaux !== false) for (const r of rings) (r.g || r.m || r).visible = false; for (const e of enemies) e.g.visible = false; ball.g.visible = false; for (const c of clouds) (c.g || c).visible = !!q.nuages;
    player.pos.set(q.x, q.y, q.z); G.position.set(q.x, q.y, q.z); G.rotation.set(0, 0, 0); G.updateMatrixWorld(true);
    // mains sur le manche, pieds repliés vers l'arrière (dans le repère du balai)
    const gp = (x, y, z) => V(x, y, z).applyMatrix4(G.matrixWorld);
    saisit('r', q.mains[0], -1, B.upperarm_r, B.lowerarm_r, B.hand_r); saisit('l', q.mains[1], 1, B.upperarm_l, B.lowerarm_l, B.hand_l);
    plie(B.thigh_r, B.calf_r, B.foot_r, gp(-.13, -.36, -.62), V(-.25, -.5, 1)); plie(B.thigh_l, B.calf_l, B.foot_l, gp(.13, -.42, -.5), V(.25, -.5, 1));
    if (!B._pied) B._pied = [B.foot_r.quaternion.clone(), B.foot_l.quaternion.clone()]; B.foot_r.quaternion.copy(B._pied[0]); B.foot_l.quaternion.copy(B._pied[1]); B.foot_r.updateMatrixWorld(true); B.foot_l.updateMatrixWorld(true); axe(B.foot_r, 1, 0, 0, 1.7); axe(B.foot_l, 1, 0, 0, 1.5);
    if (!B._tete) B._tete = [B.neck_01.quaternion.clone(), B.head.quaternion.clone()]; B.neck_01.quaternion.copy(B._tete[0]); B.head.quaternion.copy(B._tete[1]); B.neck_01.updateMatrixWorld(true); axe(B.neck_01, 1, 0, 0, -.35); axe(B.head, 1, 0, 0, -.42); axe(B.head, 0, 1, 0, q.regard);
    tissu(q);
    cp.needsUpdate = true; cape.computeVertexNormals();
    G.rotation.set(q.monte, q.cap, q.roule); G.updateMatrixWorld(true);
    for (const s of etin) { const { t, a, r, k } = s.userData, z = -1.35 - t * 2, rr = (.12 + t * .55) * Math.sqrt(r); s.position.set(Math.cos(a) * rr, Math.sin(a) * rr - .15 * t, z); s.scale.setScalar((.05 + .24 * k * k * k) * q.etin); s.material.color.setRGB(3.4, 2.1, .7).multiplyScalar((1 - t * .75) * (.5 + k)); s.visible = q.etin > 0; }
    // caméra : a est compté depuis le cap du balai
    const an = q.cap + q.a, C = camera; C.position.set(q.x + Math.sin(an) * q.r, q.y + q.h, q.z + Math.cos(an) * q.r); C.aspect = innerWidth / innerHeight; C.fov = q.fov; C.up.set(0, 1, 0); C.lookAt(q.x, q.y + .25, q.z); C.updateMatrixWorld(true);
    const D = V(), Rg = V().setFromMatrixColumn(C.matrixWorld, 0), Up = V().setFromMatrixColumn(C.matrixWorld, 1); C.getWorldDirection(D); const e = Math.tan(q.fov * Math.PI / 360) * q.r; C.lookAt(V(q.x, q.y + .25, q.z).addScaledVector(Rg, -q.vx * e).addScaledVector(Up, -q.vy * e)); C.updateProjectionMatrix(); C.updateMatrixWorld(true); C.getWorldDirection(D); Rg.setFromMatrixColumn(C.matrixWorld, 0); Up.setFromMatrixColumn(C.matrixWorld, 1);
    moon.visible = moonGlow.visible = false; const E = Math.tan(q.fov * Math.PI / 360) * 2400; L.position.copy(C.position).addScaledVector(D, 2400).addScaledVector(Rg, q.lune[0] * E).addScaledVector(Up, q.lune[1] * E); L.scale.setScalar(q.lune[2] * 2 * E); L.material.color.setRGB(...q.eclat); H.position.copy(L.position); H.scale.setScalar(q.lune[2] * 2 * E * q.halo); H.material.color.setRGB(...q.lueur);
    const pose = (l, d, i) => { l.intensity = i; l.target.position.copy(G.position); l.position.copy(G.position).addScaledVector(D, d[2] * 8).addScaledVector(Rg, d[0] * 8).addScaledVector(Up, d[1] * 8); l.target.updateMatrixWorld(); l.updateMatrixWorld(); };
    pose(cle, q.dcle || [-.5, .5, -1], q.cle); pose(contre, q.dcontre || [.4, .7, 1], q.contre); pose(bleu, [-1, -.3, .3], q.bleu);
    for (let i = 0; i < 3; i++) image(1); return renderer.domElement.toDataURL('image/png');
  };
}
