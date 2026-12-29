"""Manto da serra: o mato e o relevo do prado, vistos do alto (mosaico de 104 m).

Uso: python3 tools/manto.py  ->  public/tex/manto.jpg
O terreno (src/terrainMaterial.ts) lê três coisas nesta imagem, uma por canal:
  R  onde há moitas (0 = prado, 1 = copa)
  G  luz pintada de cada moita (clara em cima, funda em baixo) e, à volta, a sombra que ela deita
  B  relevo do prado: erva alta e rasa (0,5 = neutro)
As moitas a sério (vegetation.ts) só existem perto da câmara: daqui para longe é esta pintura que veste as encostas.
"""
import math, os
import numpy as np
from PIL import Image

N, M = 1024, 104.0           # píxeis e metros de lado
PX = N / M
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'tex')
fx = np.fft.fftfreq(N)[:, None]; fy = np.fft.fftfreq(N)[None, :]; fr = np.sqrt(fx ** 2 + fy ** 2)


def fractal(seed, beta, lo, hi):
    r = np.random.default_rng(seed); F = np.fft.fft2(r.standard_normal((N, N))); f = fr.copy(); f[0, 0] = 1
    F *= f ** (-beta / 2); F[(fr < lo) | (fr > hi)] = 0; F[0, 0] = 0
    x = np.real(np.fft.ifft2(F)); return (x - x.mean()) / (x.std() + 1e-9)


def blur(a, s):
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * math.pi ** 2 * s ** 2 * fr ** 2)))


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
cover = np.zeros((N, N), np.float32); tone = np.zeros((N, N), np.float32) + 0.3; shade = np.zeros((N, N), np.float32)


def puff(cx, cy, r, base):
    """Uma bola de folhas pintada: luz de cima à esquerda, orla recortada e sombra no chão para baixo à direita."""
    R = int(r * 2.2) + 3; ix, iy = int(cx), int(cy)
    ys = np.arange(iy - R, iy + R) % N; xs = np.arange(ix - R, ix + R) % N
    gx, gy = np.meshgrid(np.arange(ix - R, ix + R) - cx, np.arange(iy - R, iy + R) - cy)
    a = np.arctan2(gy, gx); rr = r * (1 + 0.1 * np.sin(a * 5 + cx) + 0.07 * np.sin(a * 9 + cy)); d = np.hypot(gx, gy) / rr
    sel = np.ix_(ys, xs)
    sd = np.hypot(gx - r * 0.5, gy - r * 0.55) / (r * 1.12)
    shade[sel] = np.maximum(shade[sel], (1 - ss(0.55, 1.15, sd)) * 0.9)
    z = np.sqrt(np.clip(1 - d * d, 0, 1)); l = (-gx / rr * 0.5 - gy / rr * 0.55 + z * 0.68)
    k = 1 - ss(0.86, 1.02, d)
    tone[sel] = tone[sel] * (1 - k) + np.clip(base * (0.22 + 0.95 * np.clip(l, 0, 1)), 0, 1) * k
    cover[sel] = np.maximum(cover[sel], k)


r = np.random.default_rng(5)
# Bosquetes redondos, com clareiras largas entre eles, e uma moita solta aqui e ali.
place = fractal(3, 3.0, 0, 0.009)
todo = []
while len(todo) < 1500:
    x, y = r.random(2) * N
    if place[int(y), int(x)] < r.uniform(0.3, 1.1) and r.random() > 0.035: continue
    big = r.uniform(1.1, 2.5) * PX
    n = int(r.integers(3, 8)); base = r.uniform(0.72, 1.05)
    for k in range(n):
        a = r.random() * 6.28; q = r.uniform(0, 1.25) * big
        todo.append((y + math.sin(a) * q, x + math.cos(a) * q, big * r.uniform(0.45, 0.85), base * r.uniform(0.9, 1.1)))
for y, x, q, base in sorted(todo): puff(x, y, q, base)

# Relevo do prado: ondas de erva alta e tufos.
tall = fractal(11, 2.2, 0.004, 0.05); tuft = fractal(12, 1.3, 0.03, 0.22)
gnd = 0.5 + 0.085 * tall + 0.055 * tuft
# Fora das moitas, o canal da luz guarda a sombra que elas deitam no chão (1 = ao sol).
tone = tone * cover + (1 - shade * 0.62) * (1 - cover)
out = np.stack([cover, blur(tone, 0.6), np.clip(gnd, 0, 1)], -1)
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'manto.jpg'), quality=86, subsampling=0)
print('manto', out.reshape(-1, 3).mean(0).round(3))
