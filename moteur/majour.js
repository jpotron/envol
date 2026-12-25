// Mise à jour toute seule. Une application Android reste en mémoire quand on la quitte : la page n'est pas rechargée et le joueur garde l'ancien jeu.
// À l'ouverture, au retour dans le jeu et toutes les dix minutes, on compare la version qui tourne à celle du site ; dès que le jeu est au menu, on recharge.
//   <html data-version="vertige-v5" data-date="25 décembre 2026"> : la même version que VERSION dans sw.js ;  majour({ ou: élément du menu, libre: () => vrai si on peut recharger })
export function majour({ ou, libre, essai = false }) {
  const H = document.documentElement.dataset, ici = H.version; if (!ici || !ou) return null; const p = document.createElement('div'); p.className = 'version'; p.style.cssText = 'font-size:12px;line-height:1.4;opacity:.7;margin-top:10px;pointer-events:none'; ou.append(p);
  const dit = t => { p.textContent = 'Version du ' + H.date + t; }, garde = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { } return null; }; dit(''); if (location.protocol !== 'https:' && !essai) return null; let neuve = null, dernier = -1e9, occupe = false;
  async function voir() {
    if (occupe || neuve || document.hidden || performance.now() - dernier < 20000) return; occupe = true; dernier = performance.now();
    try {
      const v = /VERSION *= *'([^']+)'/.exec(await (await fetch('sw.js', { cache: 'no-store' })).text())?.[1]; if (v === ici) dit(' · à jour'); else if (v) {
        // déjà rechargé pour cette version, sans effet : ne pas tourner en rond
        if (garde('maj') === v) dit(' · ferme puis rouvre le jeu pour recevoir la nouvelle version'); else {
          dit(' · nouvelle version, téléchargement…'); const r = await navigator.serviceWorker?.getRegistration?.(); if (r) { await r.update().catch(() => { }); const w = r.installing || r.waiting; if (w) await new Promise(f => { const e = () => { if (w.state === 'activated' || w.state === 'redundant') f(); }; w.addEventListener('statechange', e); e(); setTimeout(f, 90000); }); } // redundant : plus assez de place pour deux copies du jeu ; on recharge quand même, le code vient du réseau
          await fetch(location.href, { cache: 'reload' }); neuve = v; applique();
        }
      }
    } catch (e) { dit(''); } occupe = false;
  }
  function applique() { if (!neuve || document.hidden) return; if (libre()) { garde('maj', neuve); location.reload(); } else dit(' · nouvelle version prête, elle s’installera au menu'); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) voir(); }); addEventListener('pageshow', voir); setInterval(() => { applique(); if (performance.now() - dernier > 600000) voir(); }, 3000); voir(); return { voir };
}
