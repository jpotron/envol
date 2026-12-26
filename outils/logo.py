# Icônes du jeu et de l'application à partir des trois photos prises par outils/logo.js (serrée, moyenne, large), en PNG carrés de 1024 px.
# usage : python3 outils/logo.py serree.png moyenne.png large.png
import sys, os, cv2, numpy as np
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); A = os.path.join(R, 'app-android', 'assets'); I = os.path.join(R, 'icones')
NOIR, GAIN, GAMMA, COULEUR, CONTRASTE, SANG = .02, 1.10, .92, 1.12, .32, 1
def eclat(im):   # un peu plus de lumière et de couleur : l'icône est petite et doit se lire de loin
    f = im.astype(np.float32) / 255; f = np.clip((f - NOIR) * GAIN, 0, 1) ** GAMMA; g = f @ np.float32([.114, .587, .299]); g = g[..., None]; f = np.clip(g + (f - g) * COULEUR, 0, 1)
    if SANG < 1:   # taches rouges adoucies
        r = np.clip((f[..., 2:] - np.maximum(f[..., 1:2], f[..., :1]) * 1.28) * 9, 0, 1) * (np.abs(f[..., 1:2] - f[..., :1]) < .10); r = cv2.GaussianBlur(r.astype(np.float32), (0, 0), 1.5)[..., None]; h = f @ np.float32([.114, .587, .299]); brun = h[..., None] * np.float32([.72, .84, 1.12]); f = f * (1 - r * (1 - SANG)) + brun * r * (1 - SANG)
    s = f * f * (3 - 2 * f); return np.clip((f * (1 - CONTRASTE) + s * CONTRASTE) * 255, 0, 255).astype(np.uint8)
def taille(im, n):   # réduction propre, puis netteté
    p = cv2.resize(im, (n, n), interpolation=cv2.INTER_AREA); b = cv2.GaussianBlur(p, (0, 0), .8); return cv2.addWeighted(p, 1.45, b, -.45, 0)
def arrondi(im, r):
    n = im.shape[0]; m = np.zeros((n * 4, n * 4), np.uint8); k = int(r * n * 4); cv2.rectangle(m, (k, 0), (n * 4 - k, n * 4), 255, -1); cv2.rectangle(m, (0, k), (n * 4, n * 4 - k), 255, -1)
    for x in (k, n * 4 - k):
        for y in (k, n * 4 - k): cv2.circle(m, (x, y), k, 255, -1)
    return np.dstack([im, cv2.resize(m, (n, n), interpolation=cv2.INTER_AREA)])
if __name__ == '__main__':
    s, m, l = (eclat(cv2.imread(f)) for f in sys.argv[1:4]); w = lambda d, n, im: cv2.imwrite(os.path.join(d, n), im, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    w(I, 'icone-192.png', taille(s, 192)); w(I, 'icone-512.png', taille(s, 512)); w(I, 'icone-maskable-512.png', taille(m, 512)); w(A, 'icon.png', s); w(A, 'android-icon-foreground.png', l); w(A, 'splash-icon.png', arrondi(taille(s, 512), .22)); print('icônes faites')
