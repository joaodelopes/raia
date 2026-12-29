"""Gera as texturas próprias do Raia (tudo procedimental, tudo em mosaico).

Uso: python3 tools/textures.py  ->  public/tex/*.jpg e src/texmeta.ts
Cada textura é desenhada à mão em código: erva, erva seca, terra, granito,
cal, telha de canudo, alvenaria de granito, madeira e folhagem.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 512
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'tex')
os.makedirs(OUT, exist_ok=True)

FX = np.fft.fftfreq(N)[:, None]
FY = np.fft.fftfreq(N)[None, :]
FR = np.sqrt(FX ** 2 + FY ** 2)


def fractal(seed, beta=2.0, lo=0.0, hi=0.5):
    """Ruído fractal periódico (mosaico perfeito), média 0 e desvio 1."""
    r = np.random.default_rng(seed)
    F = np.fft.fft2(r.standard_normal((N, N)))
    f = FR.copy(); f[0, 0] = 1
    F *= f ** (-beta / 2)
    F[(FR < lo) | (FR > hi)] = 0
    F[0, 0] = 0
    x = np.real(np.fft.ifft2(F))
    return (x - x.mean()) / (x.std() + 1e-9)


def blur(a, sigma):
    """Desfoque gaussiano periódico."""
    g = np.exp(-2 * (math.pi ** 2) * (sigma ** 2) * FR ** 2)
    if a.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.stack([blur(a[..., i], sigma) for i in range(a.shape[2])], -1)


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    a = np.asarray(a, np.float32); b = np.asarray(b, np.float32)
    return a + (b - a) * t[..., None]


def normals(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-gx, gy, np.ones_like(h)], -1)  # y da imagem para baixo -> verde para cima
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def lit(h, strength, light=(-0.55, -0.55, 0.65)):
    """Sombreado pintado: luz vinda de cima à esquerda (em coordenadas de imagem)."""
    n = normals(h, strength)
    L = np.array([light[0], -light[1], light[2]], np.float32)
    L /= np.linalg.norm(L)
    return np.clip((n * L).sum(-1), 0, 1)


def voronoi(seed, count, aspect=1.0, warp=0.0):
    """Distâncias F1, F2 e índice da célula, periódicas (com deformação opcional)."""
    r = np.random.default_rng(seed)
    pts = r.random((count, 2)) * N
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    if warp:
        xx = xx + warp * fractal(seed + 101, 2.2, 0, 0.1)
        yy = yy + warp * fractal(seed + 102, 2.2, 0, 0.1)
    f1 = np.full((N, N), 1e9, np.float32); f2 = np.full((N, N), 1e9, np.float32)
    idx = np.zeros((N, N), np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx - px); dx = np.minimum(dx, N - dx)
        dy = np.abs(yy - py); dy = np.minimum(dy, N - dy) * aspect
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        idx = np.where(closer, i, idx)
        f1 = np.where(closer, d, f1)
    return f1, f2, idx


def wrap_draw(draw, fn, x, y, margin):
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            if -margin < x + ox < N + margin and -margin < y + oy < N + margin:
                fn(draw, x + ox, y + oy)


def strokes(img, seed, count, palette_fn, length=(4, 9), width=(1, 2), angle_spread=math.pi):
    """Pinceladas curtas (lâminas de erva) desenhadas em mosaico."""
    r = np.random.default_rng(seed)
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y = r.random() * N, r.random() * N
        L = r.uniform(*length); a = -math.pi / 2 + r.uniform(-angle_spread, angle_spread) / 2
        w = int(r.integers(width[0], width[1] + 1))
        col = tuple(int(c * 255) for c in np.clip(palette_fn(r, x, y), 0, 1))
        dx, dy = math.cos(a) * L, math.sin(a) * L
        wrap_draw(d, lambda dr, X, Y: dr.line([(X, Y), (X + dx, Y + dy)], fill=col, width=w), x, y, 12)
    return np.asarray(im, np.float32) / 255


def save(name, rgb, q=90):
    a = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a).save(os.path.join(OUT, name + '.jpg'), quality=q, subsampling=0 if name.endswith('_n') else 2)
    return a


def save_normal(name, h, strength):
    n = normals(h, strength)
    save(name + '_n', n * 0.5 + 0.5, 92)


META = {}


def done(name, rgb):
    a = save(name, rgb)
    META[name] = [round(float(c), 4) for c in (a.reshape(-1, 3).mean(0) / 255)]
    print(name, META[name])


# ---------------------------------------------------------------- tufos pintados (estilo cartoon)
def tufts(img, seed, dark, light, tips, count=None):
    """Tufos redondos pintados por cima, cada um com sombra em baixo, corpo e brilho em cima,
    como a erva dos jogos de construção de reinos vista do alto: lê-se de longe como um padrão vivo."""
    r = np.random.default_rng(seed)
    count = count or int(N * N / 2300)
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).convert('RGBA')
    lay = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    def C(c, a=255): return tuple(int(min(1, max(0, v)) * 255) for v in c) + (a,)
    for _ in range(count):
        x, y = r.random() * N, r.random() * N
        R = r.uniform(0.026, 0.05) * N
        g = r.uniform(0.88, 1.1)
        t_ = r.uniform(0.15, 0.5)
        sh = C(np.array(dark) * 0.7, 130)
        body = C((np.array(light) * (1 - t_) + np.array(dark) * t_) * g, 205)
        hi = C(np.array(tips) * g * 1.06, 160)
        subs = [(r.uniform(-0.55, 0.55) * R, r.uniform(-0.45, 0.45) * R, r.uniform(0.38, 0.62) * R) for _ in range(int(r.integers(3, 6)))]
        def blob(dr, X, Y):
            for sx, sy, rr in subs:
                dr.ellipse([X + sx - rr + rr * 0.25, Y + sy - rr * 0.8 + rr * 0.35, X + sx + rr + rr * 0.25, Y + sy + rr * 0.8 + rr * 0.35], fill=sh)
            for sx, sy, rr in subs:
                dr.ellipse([X + sx - rr, Y + sy - rr * 0.85, X + sx + rr, Y + sy + rr * 0.85], fill=body)
            for sx, sy, rr in subs:
                dr.ellipse([X + sx - rr * 0.55, Y + sy - rr * 0.7, X + sx + rr * 0.15, Y + sy - rr * 0.1], fill=hi)
        wrap_draw(d, blob, x, y, R * 1.8)
    lay = lay.filter(ImageFilter.GaussianBlur(N / 600))
    out = Image.alpha_composite(im, lay).convert('RGB')
    a = np.asarray(out, np.float32) / 255
    # pinceladas finas por cima, para não ficar liso
    return a * 0.8 + np.clip(img, 0, 1) * 0.2


# ---------------------------------------------------------------- erva verde
def grass(name, seed, dark, mid, light, tips, flowers):
    big = fractal(seed, 2.6, 0, 0.08)
    mid_n = fractal(seed + 1, 1.6, 0.02, 0.25)
    base = lerp(dark, mid, ss(-1.2, 1.2, big + 0.4 * mid_n))
    clump = ss(-0.3, 1.4, fractal(seed + 2, 2.0, 0.01, 0.12))
    def pal(r, x, y):
        t = r.random()
        c = np.array(mid if t < 0.45 else light if t < 0.85 else tips, np.float32)
        c *= r.uniform(0.82, 1.12)
        # mais claro nos tufos
        k = clump[int(y) % N, int(x) % N]
        return c * (0.85 + 0.3 * k)
    img = strokes(base, seed + 3, 26000, pal, (4, 10), (1, 2), 1.6)
    # sombra entre tufos (oclusão pintada)
    ao = 0.78 + 0.22 * ss(-1.4, 0.8, fractal(seed + 4, 1.8, 0.02, 0.3))
    img = img * ao[..., None]
    img = blur(img, 0.5) * 0.35 + img * 0.65
    if flowers: img = tufts(img, seed + 9, dark, light, tips)   # só no verde; a erva seca fica rasa
    if flowers:
        r = np.random.default_rng(seed + 5)
        im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
        patch = fractal(seed + 6, 2.4, 0, 0.06)
        for _ in range(flowers):
            x, y = r.random() * N, r.random() * N
            if patch[int(y), int(x)] < 0.4: continue
            col = [(250, 246, 230), (250, 214, 60), (190, 130, 200), (250, 250, 250)][r.integers(0, 4)]
            rad = r.uniform(1.2, 2.2)
            wrap_draw(d, lambda dr, X, Y: dr.ellipse([X - rad, Y - rad, X + rad, Y + rad], fill=col), x, y, 4)
        img = np.asarray(im, np.float32) / 255
    done(name, img)


grass('erva', 10, (0.17, 0.33, 0.07), (0.33, 0.52, 0.13), (0.47, 0.66, 0.2), (0.62, 0.74, 0.3), 900)
grass('erva_seca', 20, (0.42, 0.36, 0.16), (0.66, 0.56, 0.26), (0.8, 0.7, 0.38), (0.88, 0.8, 0.5), 0)

# ---------------------------------------------------------------- terra
def dirt():
    n1 = fractal(30, 2.2, 0, 0.2); n2 = fractal(31, 1.2, 0.05, 0.5)
    base = lerp((0.44, 0.27, 0.16), (0.66, 0.46, 0.3), ss(-1.5, 1.5, n1 + 0.35 * n2))
    h = 0.4 * n1 + 0.25 * n2
    # pedrinhas
    r = np.random.default_rng(32)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    hp = np.zeros((N, N), np.float32); colp = np.zeros((N, N, 3), np.float32); mask = np.zeros((N, N), np.float32)
    for _ in range(520):
        px, py = r.random() * N, r.random() * N; rad = r.uniform(1.5, 6.5) if r.random() < 0.9 else r.uniform(7, 11)
        x0, x1, y0, y1 = int(px - rad - 2), int(px + rad + 3), int(py - rad - 2), int(py + rad + 3)
        ys = np.arange(y0, y1) % N; xs = np.arange(x0, x1) % N
        gx, gy = np.meshgrid(np.arange(x0, x1) - px, np.arange(y0, y1) - py)
        d = np.sqrt((gx / rad) ** 2 + (gy / (rad * r.uniform(0.6, 1))) ** 2)
        dome = np.clip(1 - d * d, 0, 1)
        sub = np.ix_(ys, xs)
        hp[sub] = np.maximum(hp[sub], dome * rad * 0.35)
        m = (dome > 0).astype(np.float32)
        g = r.uniform(0.5, 0.82); c = np.array([g * 1.04, g, g * 0.92]) if r.random() < 0.7 else np.array([0.72, 0.56, 0.42])
        colp[sub] = np.where(m[..., None] > 0, c, colp[sub]); mask[sub] = np.maximum(mask[sub], m)
    shade = lit(h * 2 + hp, 1.0)
    col = lerp(base, colp, mask) * (0.55 + 0.6 * shade)[..., None]
    # sombra de contacto das pedras
    contact = blur(mask, 2.0)
    col *= (1 - 0.25 * np.clip(contact - mask, 0, 1))[..., None]
    # raízes e erva seca dispersas
    col = strokes(col, 33, 900, lambda r, x, y: np.array([0.7, 0.62, 0.34]) * r.uniform(0.7, 1.1), (3, 7), (1, 1), 2 * math.pi)
    done('terra', col)
    return h


dirt()

# ---------------------------------------------------------------- granito (rocha do terreno)
def granite(name, seed, cells):
    f1, f2, idx = voronoi(seed, cells, 1.0, 9.0)
    crack = ss(0, 5, f2 - f1)
    r = np.random.default_rng(seed + 1)
    cell_h = r.random(cells).astype(np.float32)[idx]
    n = fractal(seed + 2, 2.0, 0, 0.3)
    h = crack * (0.6 + 0.6 * cell_h) * 6 + n * 1.2 + ss(0, 40, f1) * -2
    shade = lit(h, 1.6)
    tone = r.random(cells).astype(np.float32)[idx]
    base = lerp((0.5, 0.48, 0.44), (0.7, 0.67, 0.6), ss(-1, 1.5, n * 0.6 + tone * 1.4 - 0.5))
    speck = fractal(seed + 3, 0.2, 0.2, 0.5)
    base = base * (1 + 0.12 * np.clip(speck, -2, 2))[..., None]
    base = np.where((speck > 2.2)[..., None], np.array([0.2, 0.2, 0.2]), base)
    lich = ss(1.0, 1.8, fractal(seed + 4, 2.2, 0.01, 0.2) + 0.5 * speck)
    base = lerp(base, (0.72, 0.7, 0.42), lich * 0.6)
    col = base * (0.45 + 0.75 * shade)[..., None] * (0.55 + 0.45 * crack)[..., None]
    done(name, col)
    return h


hr = granite('rocha', 40, 34)
save_normal('rocha', hr, 0.8)

# ---------------------------------------------------------------- cal
def plaster():
    n1 = fractal(50, 2.4, 0, 0.15); n2 = fractal(51, 1.0, 0.1, 0.5)
    brush = blur(fractal(52, 1.0, 0.02, 0.5), 1.0)
    v = 0.92 + 0.025 * n1 + 0.012 * n2 + 0.015 * np.clip(brush, -2, 2)
    pits = ss(2.6, 3.4, fractal(53, 0.0, 0.2, 0.5))
    v = v - 0.12 * pits
    col = np.stack([v * 1.0, v * 0.985, v * 0.95], -1)
    done('cal', col)
    save_normal('cal', 2 * n2 + 3 * brush - 4 * pits, 0.15)


plaster()

# ---------------------------------------------------------------- telha de canudo
def tiles():
    """Telha de canudo vista de cima: imagem de cima = cumeeira, de baixo = beiral."""
    cols, rows = 8, 5
    W, H = N // cols, N / rows
    r = np.random.default_rng(60)
    col = np.zeros((N, N, 3), np.float32) + np.array([0.16, 0.07, 0.04])
    h = np.full((N, N), -6.0, np.float32)
    shadow = np.ones((N, N), np.float32)
    lip = 12.0
    tw = W * 0.94
    for k in range(rows + 1, -2, -1):  # de baixo para cima: a telha de cima fica por cima
        for c in range(cols):
            x0 = c * W + (W - tw) / 2
            y0 = k * H + (H / 2) * (c % 2)
            colr = np.array([0.78, 0.4, 0.21]) * r.uniform(0.72, 1.1) + np.array([0.05, 0.04, 0.02]) * r.uniform(-1, 1)
            xs = np.arange(int(x0), int(x0 + tw) + 1)
            u = (xs + 0.5 - x0 - tw / 2) / (tw / 2)
            prof = np.sqrt(np.clip(1 - u * u, 0, 1))
            for y in range(int(y0 - 4), int(y0 + H + lip + 1)):
                t = (y - y0) / H
                taper = 1 - 0.08 * np.clip(t, 0, 1)
                uu = u / taper
                inside = (np.abs(uu) < 1) & ((y - y0) < H + lip * np.sqrt(np.clip(1 - uu * uu, 0, 1)))
                if not inside.any(): continue
                pr = np.sqrt(np.clip(1 - uu * uu, 0, 1))
                shade = np.clip(0.3 + 0.62 * pr + 0.32 * (-uu) * pr, 0.15, 1.15)
                dirt = 1 - 0.28 * ss(0.75, 1.15, t)
                yi = y % N; xi = xs % N
                col[yi, xi[inside]] = (colr[None, :] * (shade * dirt)[:, None])[inside]
                h[yi, xi[inside]] = (pr * 8 + np.clip(t, 0, 1.2) * 3)[inside]
                shadow[yi, xi[inside]] = 1
            # sombra do lábio sobre a telha de baixo
            for y in range(int(y0 + H + 2), int(y0 + H + lip + 12)):
                yi = y % N; xi = xs % N
                uu = u
                edge = H + lip * np.sqrt(np.clip(1 - uu * uu, 0, 1))
                d = (y - y0) - edge
                m = (d > 0) & (d < 10) & (np.abs(uu) < 1.05)
                shadow[yi, xi[m]] = np.minimum(shadow[yi, xi[m]], 0.55 + 0.045 * d[m])
    n = fractal(61, 1.4, 0.03, 0.5)
    lich = ss(1.4, 2.4, fractal(62, 2.2, 0.01, 0.15) + 0.4 * n)
    col = lerp(col, (0.66, 0.64, 0.42), lich * 0.6 * (h > 0))
    col = col * (1 + 0.07 * n)[..., None] * shadow[..., None]
    done('telha', col)
    save_normal('telha', h + 0.5 * n, 0.35)


tiles()

# ---------------------------------------------------------------- alvenaria de granito (muralhas)
def masonry():
    f1, f2, idx = voronoi(70, 95, 1.7, 3.0)
    r = np.random.default_rng(71)
    edge = f2 - f1
    bev = ss(1.5, 9.0, edge)
    g = r.uniform(0.48, 0.76, 95).astype(np.float32)[idx]
    warm = (r.random(95) < 0.3).astype(np.float32)[idx]
    nfine = fractal(72, 1.2, 0.05, 0.5); nmid = fractal(73, 2.0, 0.01, 0.2)
    base = np.stack([g * (1.03 + 0.06 * warm), g * (1.0 - 0.01 * warm), g * (0.94 - 0.1 * warm)], -1)
    mortar = edge < 2.6
    base[mortar] = np.array([0.36, 0.34, 0.3])
    base = base * (1 + 0.1 * nfine + 0.06 * nmid)[..., None]
    lich = ss(1.2, 2.2, fractal(74, 2.4, 0.005, 0.12) + 0.3 * nfine)
    base = lerp(base, (0.72, 0.7, 0.42), lich * 0.5)
    dark = ss(1.0, 2.5, fractal(75, 2.6, 0.0, 0.08))
    base = base * (1 - 0.22 * dark)[..., None]
    hh = bev * 10 + 1.0 * nfine + r.random(95).astype(np.float32)[idx] * 2
    shade = lit(hh, 1.5)
    col = base * (0.4 + 0.72 * shade)[..., None] * (0.6 + 0.4 * ss(0, 6, edge))[..., None]
    done('pedra', col)
    save_normal('pedra', hh, 0.6)


masonry()

# ---------------------------------------------------------------- madeira
def wood():
    planks = 8; W = N // planks
    r = np.random.default_rng(80)
    grain = fractal(81, 1.0, 0.0, 0.5)
    g2 = np.asarray(Image.fromarray(((grain - grain.min()) / (np.ptp(grain)) * 255).astype(np.uint8)).resize((N // 16, N)).resize((N, N), Image.BILINEAR), np.float32) / 255
    col = np.zeros((N, N, 3), np.float32); h = np.zeros((N, N), np.float32)
    for p in range(planks):
        c = np.array([0.5, 0.33, 0.2]) * r.uniform(0.75, 1.15)
        xs = slice(p * W, (p + 1) * W)
        col[:, xs] = c
        u = (np.arange(W) + 0.5) / W
        h[:, xs] = np.minimum(1, np.minimum(u, 1 - u) * 14)[None, :]
    col = col * (0.75 + 0.45 * g2)[..., None]
    col = col * (0.35 + 0.65 * h)[..., None]
    done('madeira', col)


wood()

# ---------------------------------------------------------------- folhagem
def foliage():
    f1, f2, idx = voronoi(90, 60)
    r = np.random.default_rng(91)
    rad = r.uniform(26, 40, 60).astype(np.float32)[idx]
    dome = np.sqrt(np.clip(1 - (f1 / rad) ** 2, 0, 1))
    h = dome * 14
    # folhas
    im = Image.new('L', (N, N), 0); col = Image.new('RGB', (N, N), (26, 50, 14))
    dh = ImageDraw.Draw(im); dc = ImageDraw.Draw(col)
    shade = lit(h, 0.5, (-0.5, -0.6, 0.6))
    for _ in range(9000):
        x, y = r.random() * N, r.random() * N
        s = shade[int(y), int(x)]; dd = dome[int(y), int(x)]
        if dd <= 0.02 and r.random() < 0.7: continue
        L = r.uniform(4, 8); Wd = L * r.uniform(0.4, 0.6); a = r.uniform(0, math.pi)
        light = 0.25 + 0.95 * s * (0.4 + 0.6 * dd) + r.uniform(-0.08, 0.08)
        c = np.array([0.32, 0.55, 0.14]) * light + np.array([0.04, 0.02, 0.05]) * (1 - light)
        if r.random() < 0.15: c = c * np.array([1.15, 1.05, 0.7])
        cc = tuple(int(v) for v in np.clip(c, 0, 1) * 255)
        ca, sa = math.cos(a), math.sin(a)
        pts = [(L * ca, L * sa), (Wd * -sa * 0.6, Wd * ca * 0.6), (-L * ca, -L * sa), (Wd * sa * 0.6, -Wd * ca * 0.6)]
        lev = int(np.clip(dd * 200 + 40 + r.uniform(0, 15), 0, 255))
        def poly(dr, X, Y, pts=pts, cc=cc):
            dr.polygon([(X + px, Y + py) for px, py in pts], fill=cc)
        wrap_draw(dc, poly, x, y, 10)
        wrap_draw(dh, lambda dr, X, Y, pts=pts, lev=lev: dr.polygon([(X + px, Y + py) for px, py in pts], fill=lev), x, y, 10)
    c = np.asarray(col, np.float32) / 255
    hh = np.asarray(im, np.float32) / 255 * 6 + h * 0.3
    done('folha', c)
    save_normal('folha', hh, 0.9)


foliage()

# ---------------------------------------------------------------- calçada
def calcada():
    """Calçada de granito das ruas de Marvão: pedras arredondadas e irregulares, terra e musgo nas juntas."""
    cells = 380
    f1, f2, idx = voronoi(110, cells, 1.0, 2.5)
    r = np.random.default_rng(111)
    edge = f2 - f1
    dome = ss(0.0, 7.0, edge)
    tone = r.uniform(0.56, 0.86, cells).astype(np.float32)[idx]
    warm = r.random(cells).astype(np.float32)[idx]
    nfine = fractal(112, 1.0, 0.08, 0.5)
    base = np.stack([tone * (1.02 + 0.1 * warm), tone * (0.98 + 0.03 * warm), tone * (0.9 - 0.06 * warm)], -1)
    base = base * (1 + 0.08 * nfine)[..., None]
    lich = ss(1.1, 2.0, fractal(114, 2.3, 0.01, 0.2) + 0.4 * nfine)
    base = lerp(base, (0.78, 0.72, 0.42), lich * 0.45)
    gap = edge < 2.2
    moss = ss(0.2, 1.2, fractal(113, 2.2, 0.005, 0.15))
    soil = np.array([0.34, 0.27, 0.19], np.float32) * (1 - moss[..., None]) + np.array([0.3, 0.44, 0.15], np.float32) * moss[..., None]
    base = np.where(gap[..., None], soil, base)
    hh = dome * 6 + nfine * 0.6
    shade = lit(hh, 1.4)
    col = base * (0.5 + 0.62 * shade)[..., None]
    done('calcada', col)
    save_normal('calcada', hh, 0.6)


calcada()


def lum_normal(name, strength, sigma=0.8):
    """Mapa de relevo tirado da própria cor (o claro sobe), para a luz do sol pegar na erva e na terra."""
    a = np.asarray(Image.open(os.path.join(OUT, name + '.jpg')).convert('RGB'), np.float32) / 255
    h = blur(a @ np.array([0.3, 0.55, 0.15], np.float32), sigma) * 8
    save_normal(name, h, strength)


for _n in ('erva', 'erva_seca', 'terra'):
    lum_normal(_n, 0.9)

# ---------------------------------------------------------------- água (só mapa de relevo das ondas)
def water():
    big = fractal(100, 2.6, 0.004, 0.08)
    ripple = fractal(101, 1.6, 0.03, 0.3)
    # ondas alongadas na direção da corrente (v)
    stretched = np.asarray(Image.fromarray(((ripple - ripple.min()) / np.ptp(ripple) * 255).astype(np.uint8)).resize((N, N // 3)).resize((N, N), Image.BICUBIC), np.float32) / 255
    h = big * 1.5 + stretched * 4 + ripple * 0.8
    save_normal('agua', h, 0.9)


water()

ts = os.path.join(os.path.dirname(__file__), '..', 'src', 'texmeta.ts')
with open(ts, 'w') as f:
    f.write('// Gerado por tools/textures.py: cor média de cada textura (para corrigir a tinta por vértice).\n')
    f.write('export const TEX_MEAN: Record<string, [number, number, number]> = ' + json.dumps(META) + ';\n')
print('ok')
