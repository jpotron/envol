// Outils WebGL2 : programmes, images, surfaces de rendu.
export class GPU {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw Error('Ce navigateur ne sait pas afficher de 3D (WebGL2).');
    this.canvas = canvas; this.flottant = !!gl.getExtension('EXT_color_buffer_float'); if (!this.flottant) gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    const a = gl.getExtension('EXT_texture_filter_anisotropic'); this.aniso = a ? [a.TEXTURE_MAX_ANISOTROPY_EXT, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT)] : null;
    const d = gl.getExtension('WEBGL_debug_renderer_info'); this.puce = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); this.chrono = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.vide = gl.createVertexArray();
    // couleur à grande plage : compacte si possible
    this.HDR = this.flottant ? gl.R11F_G11F_B10F : gl.RGBA16F; const n = [...(gl.getInternalformatParameter(gl.RENDERBUFFER, this.HDR, gl.SAMPLES) || [])]; this.msaaMax = n.length ? Math.max(...n) : 0;
  }
  prog(vs, fs, nom = '') { // compilation lancée tout de suite, vérifiée plus tard : les téléphones compilent en parallèle
    const gl = this.gl, p = gl.createProgram(), S = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); return o; }); gl.linkProgram(p); return { p, S, nom, u: null };
  }
  fini(P) {
    const gl = this.gl; if (P.u) return P;
    if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) throw Error('Programme ' + P.nom + ' : ' + P.S.map(s => gl.getShaderInfoLog(s) || '').join('\n') + (gl.getProgramInfoLog(P.p) || ''));
    P.u = {}; P.t = {}; let unite = 0; gl.useProgram(P.p); const n = gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(P.p, i), nom = a.name.replace(/\[0\]$/, ''), l = gl.getUniformLocation(P.p, a.name); P.u[nom] = l; if ([gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE].includes(a.type)) { P.t[nom] = unite; gl.uniform1i(l, unite++); } }
    for (const s of P.S) gl.deleteShader(s); return P;
  }
  // attend des programmes sans figer la page : la puce les compile en parallèle quand elle sait le faire ; pas() après chacun
  async finis(L, pas = () => {}) { const gl = this.gl, x = gl.getExtension('KHR_parallel_shader_compile'); for (const P of L) { if (x && !P.u) for (let i = 0; i < 3000 && !gl.getProgramParameter(P.p, x.COMPLETION_STATUS_KHR); i++) await new Promise(f => setTimeout(f, 10)); this.fini(P); pas(); } }
  // attend que la puce ait vraiment fini ce qu'on lui a demandé, sans figer la page
  async repos() { const gl = this.gl, f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 200; i++) { const e = gl.clientWaitSync(f, 0, 0); if (e === gl.ALREADY_SIGNALED || e === gl.CONDITION_SATISFIED) break; await new Promise(r => setTimeout(r, 15)); } gl.deleteSync(f); }
  lie(P, nom, tex, cible, ech = null) { const u = P.t[nom]; if (u === undefined) return; const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(cible || gl.TEXTURE_2D, tex); gl.bindSampler(u, ech); }
  async image(url, cote) {
    const r = await fetch(url); if (!r.ok) throw Error('Fichier manquant : ' + url); const b = await r.blob(), o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    let im = await createImageBitmap(b, o); if (cote && im.width > cote) { im.close(); im = await createImageBitmap(b, { ...o, resizeWidth: cote, resizeHeight: cote, resizeQuality: 'high' }); } return im;
  }
  tex(im, { srgb, mip = true, rep, repY } = {}) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); const f = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    if (im.data) gl.texImage2D(gl.TEXTURE_2D, 0, f, im.width, im.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, im.data); else gl.texImage2D(gl.TEXTURE_2D, 0, f, gl.RGBA, gl.UNSIGNED_BYTE, im);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D); this.regle(gl.TEXTURE_2D, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.LINEAR, rep ? gl.REPEAT : gl.CLAMP_TO_EDGE, repY === false ? gl.CLAMP_TO_EDGE : undefined); if (im.close) im.close(); return t;
  }
  regle(c, min, mag, w, wt = w) { const gl = this.gl; gl.texParameteri(c, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(c, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(c, gl.TEXTURE_WRAP_S, w); gl.texParameteri(c, gl.TEXTURE_WRAP_T, wt); }
  pile(n, couches, srgb, aniso = 1, w) { const gl = this.gl, t = gl.createTexture(), c = gl.TEXTURE_2D_ARRAY; gl.bindTexture(c, t); gl.texStorage3D(c, Math.log2(n) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, n, n, couches); this.regle(c, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, w || gl.REPEAT); if (this.aniso && aniso > 1) gl.texParameterf(c, this.aniso[0], Math.min(aniso, this.aniso[1])); return t; }
  cible(w, h, f, { prof, lin = true, mip = 0 } = {}) {
    const gl = this.gl, t = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mip || 1, f, w, h); const l = lin ? gl.LINEAR : gl.NEAREST; this.regle(gl.TEXTURE_2D, l, l, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, prof === 'seule' ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const c = { t, f: fb, w, h };
    if (prof === 'texture') { c.z = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, c.z); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h); this.regle(gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, c.z, 0); }
    if (prof === 'tampon') { c.r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c.r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, c.r); } return c;
  }
  lisse(w, h, f, n) { // surface à plusieurs points par pixel (bords lissés)
    const gl = this.gl, fb = gl.createFramebuffer(), c = { f: fb, w, h, R: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); for (const [fo, at] of [[f, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); c.R.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fo, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); } return c;
  }
  jette(c) { if (!c) return; const gl = this.gl; for (const t of [c.t, c.z]) if (t) gl.deleteTexture(t); for (const r of [c.r, ...(c.R || [])]) if (r) gl.deleteRenderbuffer(r); if (c.f) gl.deleteFramebuffer(c.f); }
  tampon(cible, d, usage) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(cible, b); gl.bufferData(cible, d, usage || gl.STATIC_DRAW); return b; }
  // passe plein écran ; tex : { nom: texture ou [texture, réglage de lecture] }
  plein(P, c, tex, f) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, c ? c.f : null); gl.viewport(0, 0, c ? c.w : this.canvas.width, c ? c.h : this.canvas.height); gl.useProgram(P.p); for (const k in tex) { const t = tex[k]; if (Array.isArray(t)) this.lie(P, k, t[0], null, t[1]); else this.lie(P, k, t); } if (f) f(P.u); gl.bindVertexArray(this.vide); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}
