# sh outils/planche.sh <page> <qualité> <nom> [vues séparées par ,] [colonnes] [LxH]   ->  outils/captures/<nom>.jpg     (jeu ouvert sur le port 8765)
# vues : depart chateau rase foret sol stade soir soirsol nuit nuitsol viaduc mer abysse hall couloir ; REG="…" devant : essayer un réglage sans toucher aux fichiers
cd "$(dirname "$0")/.."; T=${6:-1600x740}
MAX=${MAX:-100} node "../Moteur commun/outils/banc.mjs" "http://localhost:8765/$1?test&qualite=$2&regl=$RG" $T "window.REGL=()=>window.__envol.ev(\`$REG\`);return (await import('/outils/planche.js')).planche('${4:-depart,chateau,rase,foret,sol,soir,nuit,nuitsol}'.split(','),${5:-4})" photo:outils/captures/$3.jpg 2>&1 | grep -v "favicon\|vibrate"
