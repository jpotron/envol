// Quel niveau de détail pour ce téléphone ? D'après le nom de la puce graphique : 0 léger, 1 moyen, 2 beau, 3 ultra.
// La finesse de l'image s'ajuste ensuite toute seule pendant le jeu.
export function niveau(puce) {
  const p = (puce || '').toLowerCase(); let m;
  if (m = p.match(/adreno[^\d]*(\d)(\d\d)/)) { const s = +m[1], n = +m[2]; return s >= 8 || (s === 7 && n >= 50) ? 3 : s === 7 && n >= 30 ? 2 : s === 7 || (s === 6 && n >= 40) ? 1 : 0; }
  if (m = p.match(/xclipse\s*(\d)(\d)?/)) return +m[1] >= 9 && +(m[2] || 0) >= 4 ? 3 : +m[1] >= 9 ? 2 : 1;
  if (m = p.match(/immortalis-g(\d+)/)) return +m[1] >= 720 ? 3 : 2;
  if (m = p.match(/mali-g(\d+)/)) return +m[1] >= 710 ? 2 : +m[1] >= 76 && +m[1] !== 510 && +m[1] !== 310 ? 1 : 0;
  if (/mali|powervr|swiftshader|llvmpipe|basic render|hd graphics/.test(p)) return 0; if (/apple/.test(p)) return 2; if (/rtx|rx [6-9]\d\d\d/.test(p)) return 3; if (/geforce|radeon/.test(p)) return 2; if (/iris|intel|uhd/.test(p)) return 0; return 1;
}
export const puceDe = () => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) throw Error('Ce navigateur ne sait pas afficher de 3D (WebGL2).'); const d = g.getExtension('WEBGL_debug_renderer_info'), n = d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''; g.getExtension('WEBGL_lose_context')?.loseContext(); return n; };
