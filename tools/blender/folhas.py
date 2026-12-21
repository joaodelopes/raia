"""Texturas das árvores, desenhadas em código (numpy + PIL; não precisa do Blender).

public/models/folhas.webp: atlas 1024² com 4 linhas (tipo de folha) × 4 variantes de cachos de 256²,
com alfa (recorte). Linhas: 0 carvalho (sobreiro e azinheira), 1 oliveira, 2 castanheiro, 3 freixo.
public/models/casca.jpg: casca de árvore em mosaico (o jogo tinge-a por espécie).

Correr: ~/bpyenv/bin/python tools/blender/folhas.py
"""
import os, math
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models')
os.makedirs(OUT, exist_ok=True)

S = 4          # sobre-amostragem (desenha a 4× e reduz: bordas suaves)
TILE = 256
T = TILE * S


def over(dst, a, rgb, x0, y0):
    """Compõe uma camada (alfa a, cor rgb [h,w,3] ou [3]) sobre dst (RGBA float) na posição x0, y0."""
    h, w = a.shape
    H, W = dst.shape[:2]
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xa >= xb or ya >= yb: return
    a = a[ya - y0:yb - y0, xa - x0:xb - x0][..., None]
    c = rgb[ya - y0:yb - y0, xa - x0:xb - x0] if np.ndim(rgb) == 3 else np.asarray(rgb)[None, None, :]
    d = dst[ya:yb, xa:xb]
    d[..., :3] = d[..., :3] * (1 - a) + c * a
    d[..., 3:] = d[..., 3:] * (1 - a) + a


def leaf(dst, cx, cy, ang, length, width, col, rng, kind):
    """Uma folha: contorno por largura w(u), nervura central, luz por inclinação e ponta mais clara."""
    r = int(length * 0.6 + width) + 2
    ys, xs = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
    ca, sa = math.cos(ang), math.sin(ang)
    u = (xs * ca + ys * sa) / length          # 0 na base, 1 na ponta
    v = (-xs * sa + ys * ca) / width          # -0,5 .. 0,5
    uu = np.clip(u, 0, 1)
    sn = lambda x: np.clip(np.sin(x), 0, 1)
    if kind == 'oliveira':
        wu = sn(np.pi * uu) ** 0.9 * 0.5
    elif kind == 'castanheiro':
        wu = (sn(np.pi * uu ** 0.8) ** 0.8) * 0.5 * (1 + 0.1 * np.sign(np.sin(uu * 70)) * (uu > 0.08))
    elif kind == 'freixo':
        wu = sn(np.pi * uu) ** 0.8 * 0.5
    else:  # carvalho: oval, base arredondada, borda levemente denteada
        wu = (sn(np.pi * np.clip(uu * 0.9 + 0.05, 0, 1)) ** 0.7) * 0.5 * (1 + 0.07 * np.sin(uu * 38))
    inside = (u >= 0) & (u <= 1) & (np.abs(v) <= wu)
    # borda suave (1 px na escala sobre-amostrada)
    edge = np.clip((wu - np.abs(v)) * width / 1.2, 0, 1) * inside
    if not edge.any(): return
    tilt = rng.uniform(-0.35, 0.35)
    shade = 0.82 + 0.25 * (v * 2 * tilt) + 0.18 * uu      # metade da folha mais clara, ponta mais clara
    rib = np.exp(-(v * width / (0.9 * S)) ** 2) * (uu < 0.95)
    c = np.asarray(col, np.float32)[None, None, :] * shade[..., None]
    c = c * (1 - 0.25 * rib[..., None])
    over(dst, edge.astype(np.float32), np.clip(c, 0, 1), int(cx) - r, int(cy) - r)


def twig(dst, pts, width, col):
    """Raminho: segmentos grossos entre pontos."""
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        n = int(max(abs(x1 - x0), abs(y1 - y0)) / 2) + 1
        for t in np.linspace(0, 1, n):
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            r = int(width) + 1
            ys, xs = np.mgrid[-r:r + 1, -r:r + 1]
            a = np.clip(width - np.hypot(xs, ys), 0, 1).astype(np.float32)
            over(dst, a, col, int(x) - r, int(y) - r)


def cluster(kind, seed):
    """Um cacho de folhas num quadrado T×T (RGBA float)."""
    rng = np.random.default_rng(seed)
    img = np.zeros((T, T, 4), np.float32)
    base = {
        'carvalho': (0.3, 0.46, 0.15), 'oliveira': (0.5, 0.56, 0.37),
        'castanheiro': (0.38, 0.6, 0.17), 'freixo': (0.44, 0.64, 0.21)
    }[kind]
    cx, cy = T / 2, T / 2
    stem = (0.3, 0.24, 0.18)
    R = T * 0.4
    # raminhos curtos a partir do centro (quase escondidos pelas folhas)
    tips = []
    nb = {'carvalho': 7, 'oliveira': 7, 'castanheiro': 5, 'freixo': 6}[kind]
    for k in range(nb):
        a = k / nb * 2 * math.pi + rng.uniform(-0.3, 0.3)
        L = R * rng.uniform(0.55, 0.85)
        ex, ey = cx + math.cos(a) * L, cy + math.sin(a) * L
        twig(img, [(cx + rng.uniform(-6, 6) * S, cy + R * 0.3), (ex, ey)], 1.3 * S, stem)
        tips.append(((cx, cy), (ex, ey), a))
    if kind == 'freixo':
        # folhas compostas: ráquis com pares de folíolos estreitos, a sair do centro em leque
        for j in range(11):
            a2 = j / 11 * 2 * math.pi + rng.uniform(-0.25, 0.25)
            L = R * rng.uniform(0.6, 0.95)
            sx, sy = cx + rng.uniform(-10, 10) * S, cy + rng.uniform(-10, 10) * S
            twig(img, [(sx, sy), (sx + math.cos(a2) * L, sy + math.sin(a2) * L)], 0.8 * S, (0.32, 0.4, 0.2))
            depth = 0.82 + 0.25 * j / 11
            for q in range(1, 7):
                t = q / 7
                px, py = sx + math.cos(a2) * L * t, sy + math.sin(a2) * L * t
                for sd in (-1, 1):
                    g = rng.uniform(0.85, 1.12) * depth
                    col = (base[0] * g, base[1] * g, base[2] * g)
                    leaf(img, px, py, a2 + sd * rng.uniform(0.9, 1.25), 26 * S, 7 * S, col, rng, kind)
            leaf(img, sx + math.cos(a2) * L, sy + math.sin(a2) * L, a2, 26 * S, 7.5 * S, (base[0] * depth, base[1] * depth, base[2] * depth), rng, kind)
    else:
        n = {'carvalho': 260, 'oliveira': 230, 'castanheiro': 34}[kind]
        Ls = {'carvalho': (15, 22), 'oliveira': (22, 30), 'castanheiro': (50, 70)}[kind]
        Ws = {'carvalho': 0.62, 'oliveira': 0.2, 'castanheiro': 0.3}[kind]
        for k in range(n):
            # folhas espalhadas num disco, viradas para fora; as primeiras (atrás) mais escuras
            rr = R * math.sqrt(rng.uniform(0.02, 1)) * (0.9 if kind == 'castanheiro' else 1)
            th = rng.uniform(0, 2 * math.pi)
            px, py = cx + math.cos(th) * rr, cy + math.sin(th) * rr
            L = rng.uniform(*Ls) * S
            ang = th + rng.uniform(-0.9, 0.9)
            depth = 0.8 + 0.3 * k / n
            g = rng.uniform(0.85, 1.15) * depth
            col = [base[0] * g, base[1] * g * rng.uniform(0.95, 1.05), base[2] * g]
            if kind == 'oliveira' and rng.random() < 0.45:   # verso prateado
                col = [0.6 * depth, 0.63 * depth, 0.55 * depth]
            leaf(img, px - math.cos(ang) * L * 0.5, py - math.sin(ang) * L * 0.5, ang, L, L * Ws, col, rng, kind)
    # recorte circular suave: o cacho não pode tocar nas bordas do quadrado
    ys, xs = np.mgrid[0:T, 0:T]
    rr = np.hypot(xs - T / 2, ys - T / 2) / (T / 2)
    img[..., 3] *= np.clip((1.0 - rr) / 0.06, 0, 1)
    return img


def dilate_rgb(img, it=24):
    """Espalha a cor das folhas para os píxeis transparentes (evita orlas escuras nos mipmaps)."""
    rgb, a = img[..., :3].copy(), img[..., 3]
    filled = a > 0.02
    rgb[~filled] = 0
    for _ in range(it):
        if filled.all(): break
        acc = np.zeros_like(rgb); cnt = np.zeros(a.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            r = np.roll(rgb, (dy, dx), (0, 1)); f = np.roll(filled, (dy, dx), (0, 1))
            acc += r * f[..., None]; cnt += f
        new = (~filled) & (cnt > 0)
        rgb[new] = acc[new] / cnt[new][:, None]
        filled = filled | new
    mean = rgb[filled].mean(0) if filled.any() else np.zeros(3)
    rgb[~filled] = mean
    return np.dstack([rgb, a])


def bark(size=512, seed=3):
    """Casca: sulcos verticais irregulares (ruído esticado) e placas; cinzenta, o jogo tinge."""
    rng = np.random.default_rng(seed)
    def noise(fx, fy, oct=4):
        out = np.zeros((size, size), np.float32); amp = 1
        for o in range(oct):
            f = np.fft.fft2(rng.normal(size=(size, size)))
            ky = np.fft.fftfreq(size)[:, None] * size; kx = np.fft.fftfreq(size)[None, :] * size
            k = np.sqrt((kx / (fx * 2 ** o)) ** 2 + (ky / (fy * 2 ** o)) ** 2)
            filt = np.exp(-k ** 2)
            n = np.real(np.fft.ifft2(f * filt)); n /= n.std() + 1e-6
            out += n * amp; amp *= 0.5
        return out / out.std()
    ridges = noise(10, 2.2)
    plates = noise(16, 6)
    fine = noise(60, 30, 2)
    v = np.tanh(ridges * 1.4) * 0.5 + 0.5
    crack = np.clip(1 - np.abs(ridges) * 2.2, 0, 1) ** 2
    lum = 0.42 + 0.3 * v - 0.3 * crack + 0.06 * plates + 0.05 * fine
    col = np.stack([lum * 1.0, lum * 0.94, lum * 0.86], -1)
    return np.clip(col, 0, 1)


def main():
    kinds = ['carvalho', 'oliveira', 'castanheiro', 'freixo']
    atlas = np.zeros((4 * T, 4 * T, 4), np.float32)
    for r, kind in enumerate(kinds):
        for c in range(4):
            atlas[r * T:(r + 1) * T, c * T:(c + 1) * T] = cluster(kind, 1000 * r + c)
        print('folhas', kind, flush=True)
    small = atlas.reshape(4 * TILE, S, 4 * TILE, S, 4)
    # média com alfa (cor pesada pelo alfa) ao reduzir
    a = small[..., 3:4]
    rgb = (small[..., :3] * a).sum((1, 3)) / np.maximum(a.sum((1, 3)), 1e-6)
    alpha = a.mean((1, 3))
    img = dilate_rgb(np.dstack([rgb, alpha]))
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'folhas.webp'), quality=90, method=5, exact=True)
    Image.fromarray((bark() * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'casca.jpg'), quality=88)
    print('ok')


if __name__ == '__main__':
    main()
