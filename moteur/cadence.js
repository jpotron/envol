// Fluidité : mesure la durée des images pendant le jeu et règle la finesse (ech, de min à 1) pour rester à 60 images par seconde.
//   const c = new Cadence({ min: .5, trop: () => … });   à chaque image : const dt = c.tic(t); if (!dt) return; const e = c.image(dt * 1000, M.ech); if (e) M.ech = e;
// trop() est appelé une seule fois, quand l'image la moins fine peine encore : retenir le niveau du dessous pour le prochain lancement.
export class Cadence {
  constructor({ min = .5, trop = () => {} } = {}) { this.min = min; this.trop = trop; this.T = []; this.av = 0; this.attente = 2; this.lourd = 0; this.frein = null; this.ips = 60; }
  // durée (s) depuis l'image d'avant, ou 0 s'il faut passer celle-ci : sur un écran à 120 Hz, une image sur deux suffit et le téléphone chauffe moins
  tic(t) { const d = (t - this.av) / 1000; if (d < .0095) return 0; this.av = t; return d; }
  // renvoie la nouvelle finesse, ou 0 si rien ne change
  image(ms, ech) {
    if (ms > 200) return 0; const T = this.T, min = this.min; T.push(ms); if (T.length < 45) return 0; const s = [...T].sort((a, b) => a - b), m = s[22], p = s[38]; T.length = 0; this.ips = 1000 / m;
    // finesse au minimum sans rien gagner : ce n'est pas elle qui limite (téléphone bridé à 30 images, économie d'énergie) ; on la remet
    const F = this.frein; if (F && !F.n && ech <= min && F.e > min + .15 && m > F.m * .9) { F.n = 40; return F.e; } if (F?.n) { if (m < F.m * 1.15 && --F.n) return 0; this.frein = null; }
    if (m > 19.5 || p > 27) { if (ech > min) { this.frein ??= { m, e: ech, n: 0 }; this.attente = 6; return Math.max(min, ech - (m > 28 ? .14 : .07)); } if (m > 23 && ++this.lourd === 6) this.trop(); }
    else if (m < 17.6 && p < 20) { this.frein = null; if (--this.attente <= 0 && ech < 1) { this.attente = 5; return Math.min(1, ech + .05); } }
    return 0;
  }
}
