/**
 * Os sons do jogo, calculados em código (não há ficheiros de som): cada função devolve uma onda mono entre −1 e 1.
 * Sem browser, para se poderem medir nos testes.
 */
export const RATE = 32000;
const TAU = Math.PI * 2;

/** Ruído repetível: o mesmo som em todos os aparelhos. */
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const make = (sec: number, f: (t: number, i: number) => number) => { const n = Math.floor(sec * RATE), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i / RATE, i); return o; };
const noise = (sec: number, seed: number) => { const r = rng(seed); return make(sec, () => r() * 2 - 1); };
/** Junta `b` a `a` a partir de `at` segundos. */
function mix(a: Float32Array, b: Float32Array, gain = 1, at = 0) { const s = Math.floor(at * RATE); for (let i = 0; i < b.length && s + i < a.length; i++) a[s + i] += b[i] * gain; return a; }

/** Filtro de estado variável: a frequência pode mudar ao longo do som. */
function filter(x: Float32Array, type: 'low' | 'band' | 'high', f: number | ((t: number) => number), q = 0.7) {
  let lo = 0, ba = 0; const o = new Float32Array(x.length), at = typeof f === 'number' ? () => f : f;
  let g = 0; const k = 1 / q;
  for (let i = 0; i < x.length; i++) {
    if (!(i & 15)) g = Math.tan(Math.PI * Math.min(0.45, at(i / RATE) / RATE));
    const hi = (x[i] - (k + g) * ba - lo) / (1 + g * (g + k)), b = g * hi + ba, l = g * b + lo;
    ba = g * hi + b; lo = g * b + l;
    o[i] = type === 'low' ? l : type === 'band' ? b * k : hi;
  }
  return o;
}
const shape = (x: Float32Array, f: (t: number) => number) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / RATE); return x; };
/** Ataque rápido e queda exponencial. */
const hit = (att: number, dec: number) => (t: number) => Math.min(1, t / att) * Math.exp(-Math.max(0, t - att) / dec);
/** Sobe, fica e desce. */
const hold = (dur: number, a: number, r: number) => (t: number) => Math.max(0, Math.min(1, t / a, (dur - t) / r));
/** Leva o pico a `peak` e apaga as pontas, para não estalar. */
function done(x: Float32Array, peak = 0.9, fade = 0.004) {
  let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v));
  const n = Math.floor(fade * RATE);
  for (let i = 0; i < x.length; i++) x[i] *= (peak / m) * Math.min(1, i / 16, (x.length - 1 - i) / n);
  return x;
}
/** Corpo que ressoa: [frequência, volume, queda em segundos]. */
const modes = (sec: number, list: number[][], att = 0.0015) => make(sec, t => { let v = 0; for (const [f, a, d] of list) v += a * Math.sin(TAU * f * t) * Math.exp(-t / d); return v * Math.min(1, t / att); });

/** Voz (gente ou bicho): cordas vocais `f0(t)` por uma boca com estas ressonâncias [frequência, volume, q]. */
function voice(sec: number, f0: (t: number) => number, mouth: number[][], rough = 0, seed = 1) {
  const r = rng(seed); let ph = 0;
  const src = make(sec, t => { ph += f0(t) / RATE; const p = ph % 1; return (p < 0.6 ? 1 - Math.cos((TAU * p) / 1.2) : 2 * Math.max(0, 1 - (p - 0.6) / 0.12)) - 1 + rough * (r() * 2 - 1); });
  const o = new Float32Array(src.length);
  for (const [f, a, q] of mouth) mix(o, filter(src, 'band', f, q), a);
  return o;
}

/** Corda dedilhada (Karplus-Strong) com par de cordas quase afinadas, como na viola campaniça. */
function pluck(f: number, sec = 2.4, seed = 3) {
  const o = new Float32Array(Math.floor(sec * RATE)), r = rng(seed);
  for (const cents of [-4, 5]) {
    // Cordas agudas perdem menos brilho por volta; o filtro atrasa `s` amostras, que se descontam no comprimento.
    const s = Math.min(0.42, Math.max(0.06, 0.36 * Math.sqrt(200 / f)));
    const per = RATE / (f * 2 ** (cents / 1200)) - s, n = Math.floor(per), frac = per - n, line = new Float32Array(n + 1);
    let last = 0;
    for (let i = 0; i <= n; i++) { last += 0.55 * (r() * 2 - 1 - last); line[i] = last; }
    // Ponto onde o dedo puxa: tira harmónicos e dá o timbre de viola.
    const src = line.slice(), pick = Math.floor(n * 0.17);
    for (let i = 0; i <= n; i++) line[i] = src[i] - src[(i + pick) % (n + 1)];
    const loss = Math.pow(0.001, 1 / (f * (1.9 + 300 / f)));
    let p = 0, prev = 0;
    for (let i = 0; i < o.length; i++) {
      const a = line[p], b = line[(p + 1) % (n + 1)], v = a * frac + b * (1 - frac), y = loss * ((1 - s) * v + s * prev);
      prev = v; o[i] += a; line[p] = y; p = (p + 1) % (n + 1);
    }
  }
  // Caixa da viola.
  const box = filter(o, 'band', 210, 1.4), top = filter(o, 'band', 480, 1.2);
  mix(o, box, 0.8); mix(o, top, 0.5);
  return done(o, 0.85, 0.12);
}
/** Flauta de cana: poucos harmónicos, sopro e um vibrato que entra devagar. */
function flute(f: number, sec = 2.6) {
  let ph = 0;
  const air = filter(noise(sec, 11), 'band', f * 1.01, 9), wide = filter(noise(sec, 12), 'high', 2600, 0.6);
  const o = make(sec, t => {
    const vib = Math.min(1, Math.max(0, (t - 0.28) / 0.5));
    ph += (f * (1 + 0.0055 * vib * Math.sin(TAU * 5.1 * t) - 0.02 * Math.exp(-t / 0.018))) / RATE;
    return (Math.sin(TAU * ph) + 0.3 * Math.sin(TAU * 2 * ph + 0.4) + 0.14 * Math.sin(TAU * 3 * ph) + 0.04 * Math.sin(TAU * 5 * ph)) * (1 + 0.09 * vib * Math.sin(TAU * 5.1 * t + 1));
  });
  mix(o, air, 1.3); mix(o, wide, 0.035);
  return done(shape(o, hold(sec, 0.05, 0.2)), 0.8);
}
/** Coro de homens a cantar “ah”, como no cante. */
function choir(f: number, sec = 3.6) {
  const o = new Float32Array(Math.floor(sec * RATE));
  [[-9, 0], [6, 0.04], [13, 0.09], [-3, 0.06]].forEach(([c, late], i) => {
    const g = f * 2 ** (c / 1200), v = voice(sec - late, t => g * (1 + 0.007 * Math.min(1, t) * Math.sin(TAU * (4.6 + i * 0.35) * t + i) - 0.05 * Math.exp(-t / 0.05)), [[620, 1, 6], [1080, 0.6, 8], [2500, 0.22, 10], [240, 0.5, 2]], 0.05, 20 + i);
    mix(o, v, 1, late);
  });
  return done(shape(o, hold(sec, 0.14, 0.35)), 0.8);
}
/** Trompa: o brilho cresce com o sopro. */
function horn(f: number, sec = 1.9) {
  let ph = 0;
  const env = hold(sec, 0.09, 0.3);
  const o = make(sec, t => {
    ph += (f * (1 + 0.004 * Math.sin(TAU * 4.8 * t) * Math.min(1, t * 2) - 0.03 * Math.exp(-t / 0.03))) / RATE;
    const e = env(t); let v = 0;
    for (let k = 1; k <= 12; k++) v += Math.sin(TAU * k * ph) * Math.exp(-((k - 1) * (1.15 - 0.72 * e)) * 0.5) / Math.sqrt(k);
    return v * e;
  });
  return done(o, 0.8, 0.02);
}

/** Sino de bronze: a vibração fica depois da pancada. */
function bell(f: number, sec: number) {
  const P = [[0.5, 0.45, 1], [1, 0.8, 0.7], [1.19, 0.55, 0.5], [1.5, 0.28, 0.38], [2, 0.75, 0.34], [2.51, 0.24, 0.22], [2.66, 0.2, 0.2], [3.01, 0.2, 0.15], [4.16, 0.14, 0.1], [5.43, 0.09, 0.06], [6.8, 0.05, 0.04]];
  const o = modes(sec, P.flatMap(([r, a, d]) => [[f * r, a, d * sec * 0.42], [f * r * 1.0013 + 0.35, a * 0.6, d * sec * 0.38]]));
  return done(mix(o, shape(filter(noise(0.03, 5), 'band', f * 7, 1.5), hit(0.001, 0.008)), 0.8), 0.9, 0.3);
}

const wood = (f: number, seed: number, crack: number) => {
  const o = modes(0.32, [[f, 1, 0.055], [f * 1.72, 0.7, 0.04], [f * 2.9, 0.45, 0.028], [f * 4.3, 0.25, 0.016]]);
  mix(o, shape(filter(noise(0.12, seed), 'band', 1500, 0.8), hit(0.0008, 0.016)), crack);
  return done(o, 0.9, 0.05);
};
const clang = (list: number[], seed: number, dec: number, sec: number, peak = 0.9) => {
  const r = rng(seed), o = modes(sec, list.flatMap(f => { const g = f * (0.985 + r() * 0.03), a = 0.4 + r() * 0.6, d = dec * (0.4 + r() * 0.9) * (2600 / (1400 + g)); return [[g, a, d], [g * 1.004, a * 0.5, d * 0.8]]; }), 0.0008);
  return done(mix(o, shape(filter(noise(0.05, seed + 1), 'high', 3000), hit(0.0005, 0.007)), 0.9), peak, 0.05);
};
/** Pio: o tom vai de `a` a `b`. */
const chirp = (o: Float32Array, at: number, dur: number, a: number, b: number, gain = 1, bend = 1) => {
  let ph = 0;
  return mix(o, make(dur, t => { const u = t / dur; ph += (a + (b - a) * u ** bend) / RATE; return (Math.sin(TAU * ph) + 0.12 * Math.sin(TAU * 2 * ph)) * Math.sin(Math.PI * u) ** 0.7; }), gain, at);
};

/** Muita gente a gritar ao mesmo tempo. */
function crowd(sec: number, glide: (t: number) => number, seed: number, n = 12) {
  const r = rng(seed), o = new Float32Array(Math.floor(sec * RATE));
  for (let i = 0; i < n; i++) {
    const f = 125 + r() * 150, late = r() * 0.22, d = sec - late - r() * 0.3, k = 0.9 + r() * 0.25, j = r() * 6;
    mix(o, shape(voice(d, t => f * glide(t / d) * (1 + 0.02 * Math.sin(TAU * 6 * t + j)), [[640 * k, 1, 4], [1250 * k, 0.8, 6], [2600 * k, 0.4, 7]], 0.22, seed + i), hold(d, 0.08, 0.4)), 0.6 + r() * 0.5, late);
  }
  return o;
}

/** Pele esticada: além do fundo, que um telemóvel não toca, a pancada da mão na madeira e na pele, que se ouve em qualquer altifalante. */
const skin = (o: Float32Array, list: number[][], slap: number, seed: number) => {
  mix(o, modes(0.3, list, 0.001));
  return mix(o, shape(filter(noise(0.12, seed), 'band', 1100, 0.7), hit(0.0008, 0.016)), slap);
};

export type SampleName = keyof typeof SAMPLES;
/** Amostras feitas uma só vez. Os instrumentos têm uma por cada quarta nota; o resto muda de tom ao tocar. */
export const SAMPLES = {
  sino: () => bell(392, 5.5),
  sineta: () => bell(660, 2.6),
  chocalho: () => { const o = new Float32Array(RATE * 0.9 | 0); [0, 0.21, 0.5].forEach((at, i) => mix(o, modes(0.4, [[1180, 1, 0.07], [1710, 0.6, 0.05], [2630, 0.5, 0.035], [3900, 0.2, 0.02]]), [1, 0.55, 0.7][i], at)); return done(o, 0.8, 0.05); },
  bigorna: () => clang([2140, 3170, 4420, 5630, 6900, 1390], 41, 0.34, 0.8),
  bigorna2: () => clang([2140, 2890, 3960, 5210, 1390], 43, 0.26, 0.7, 0.5),
  machado: () => wood(265, 51, 1.1),
  machado2: () => wood(238, 57, 1.3),
  machado3: () => wood(291, 58, 0.9),
  cortica: () => wood(420, 52, 0.8),
  martelo: () => wood(560, 53, 0.7),
  martelo2: () => wood(505, 59, 0.9),
  martelo3: () => wood(610, 60, 0.55),
  pedra: () => done(mix(modes(0.16, [[1750, 0.7, 0.022], [2650, 0.7, 0.016], [3900, 0.5, 0.012], [840, 0.4, 0.02]]), shape(filter(noise(0.14, 54), 'high', 2300), hit(0.0006, 0.018)), 0.9), 0.9, 0.03),
  enxada: () => done(mix(shape(filter(noise(0.3, 55), 'low', t => 900 - 1800 * t, 0.8), hit(0.012, 0.06)), modes(0.2, [[120, 0.7, 0.04], [340, 0.6, 0.03], [590, 0.3, 0.02]]), 0.5), 0.8, 0.05),
  ranger: () => { const o = voice(1.1, t => 62 + 26 * Math.sin(TAU * 0.9 * t) + 9 * Math.sin(TAU * 7 * t), [[520, 1, 9], [930, 0.7, 10], [1650, 0.3, 9]], 0.1, 56); return done(shape(o, t => hold(1.1, 0.25, 0.35)(t) * (0.7 + 0.3 * Math.sin(TAU * 3.1 * t))), 0.6); },
  // ---------- Bichos ----------
  ovelha: () => { const o = voice(0.95, t => 318 - 45 * t + 9 * Math.sin(TAU * 8.5 * t), [[680, 1, 6], [1750, 0.75, 8], [2700, 0.4, 9]], 0.14, 61); return done(shape(o, t => hold(0.95, 0.06, 0.28)(t) * (0.62 + 0.38 * Math.sin(TAU * 8.5 * t))), 0.8); },
  porco: () => { const o = new Float32Array(RATE * 0.75 | 0); [[0, 0.2, 92], [0.27, 0.16, 104], [0.48, 0.24, 84]].forEach(([at, d, f], i) => mix(o, shape(voice(d, t => f + 40 * Math.sin(TAU * 23 * t), [[380, 1, 3], [900, 0.6, 4], [1900, 0.2, 4]], 0.5, 62 + i), hold(d, 0.03, 0.08)), 1, at)); return done(o, 0.8); },
  galinha: () => { const o = new Float32Array(RATE * 1.05 | 0); [[0, 0.07], [0.2, 0.07], [0.36, 0.08], [0.62, 0.22]].forEach(([at, d], i) => mix(o, shape(voice(d, t => (i === 3 ? 520 + 260 * Math.sin(Math.PI * Math.min(1, t / d)) : 640 - 1900 * t), [[1050, 1, 5], [2100, 0.6, 6]], 0.12, 65 + i), hold(d, 0.012, 0.05)), i === 3 ? 1 : 0.8, at)); return done(o, 0.8); },
  // Cão: dois latidos curtos, que sobem de repente e caem.
  cao: () => { const o = new Float32Array(RATE * 0.62 | 0); [[0, 0.17], [0.3, 0.2]].forEach(([at, d], i) => mix(o, shape(voice(d, t => 210 + 330 * Math.sin(Math.PI * Math.min(1, (t / d) * 1.25)) ** 0.8, [[620, 1, 4], [1250, 0.9, 5], [2400, 0.35, 6]], 0.35, 75 + i), hold(d, 0.012, 0.09)), i ? 1 : 0.85, at)); return done(o, 0.8); },
  galo: () => { const o = new Float32Array(RATE * 2.1 | 0); ([[0, 0.17, 560, 640], [0.23, 0.13, 690, 720], [0.42, 0.34, 820, 930], [0.8, 1.15, 960, 610]] as const).forEach(([at, d, a, b], i) => mix(o, shape(voice(d, t => a + (b - a) * (t / d) ** (i === 3 ? 1.8 : 1) + 9 * Math.sin(TAU * 11 * t), [[1250, 1, 4], [2350, 0.8, 5], [3500, 0.3, 6]], 0.09, 70 + i), hold(d, 0.03, i === 3 ? 0.45 : 0.05)), i === 3 ? 1 : 0.8, at)); return done(o, 0.8); },
  // A cegonha não canta: bate o bico.
  cegonha: () => { const o = new Float32Array(RATE * 2.2 | 0); let at = 0.02; for (let i = 0; at < 2; i++) { mix(o, modes(0.05, [[1150 + (i % 3) * 60, 1, 0.006], [2250, 0.7, 0.004], [3300, 0.3, 0.003]], 0.0004), Math.sin(Math.PI * Math.min(1, at / 2.05)) ** 0.6 + 0.1, at); at += 0.1 - 0.035 * Math.sin((Math.PI * at) / 2); } return done(o, 0.7); },
  pardal: () => { const o = new Float32Array(RATE * 1 | 0), r = rng(81); for (let i = 0, at = 0; i < 6; i++) { chirp(o, at, 0.06 + r() * 0.04, 4900 + r() * 700, 3300 + r() * 500, 0.6 + r() * 0.4); at += 0.13 + r() * 0.07; } return done(o, 0.6); },
  toutinegra: () => { const o = new Float32Array(RATE * 2.3 | 0), r = rng(82); for (let at = 0; at < 2.05;) { const d = 0.05 + r() * 0.11, a = 2300 + r() * 2300; chirp(o, at, d, a, a * (0.7 + r() * 0.65), 0.5 + r() * 0.5, 0.7 + r()); at += d + 0.012 + r() * 0.05; } return done(o, 0.55); },
  abelharuco: () => { let ph = 0; const o = new Float32Array(RATE * 1.2 | 0); for (const at of [0, 0.42, 0.78]) mix(o, make(0.3, t => { ph += (2250 + 330 * Math.sin(TAU * 31 * t) - 500 * t) / RATE; return Math.sin(TAU * ph) * (0.55 + 0.45 * Math.sin(TAU * 31 * t)) * hold(0.3, 0.03, 0.1)(t); }), 1, at); return done(o, 0.5); },
  cuco: () => { const o = new Float32Array(RATE * 3.1 | 0); for (const at of [0, 1.15, 2.3]) for (const [d, f, l] of [[0, 632, 0.2], [0.3, 508, 0.34]]) mix(o, make(l, t => (Math.sin(TAU * f * t) + 0.1 * Math.sin(TAU * 2 * f * t)) * hold(l, 0.035, 0.1)(t)), 1, at + d); return done(o, 0.5); },
  // Mocho-de-orelhas: um assobio curto e redondo, sempre igual, nas noites quentes.
  mocho: () => done(make(0.34, t => Math.sin(TAU * (1290 * t - 60 * t * t)) * hold(0.34, 0.05, 0.16)(t) + 0.06 * Math.sin(TAU * 2580 * t) * hold(0.34, 0.05, 0.2)(t)), 0.6, 0.02),
  // Grilos: três toques seguidos de asa, sem pressa.
  grilo: () => { const o = new Float32Array(RATE * 1.5 | 0); for (const [at, f] of [[0, 4150], [0.52, 4120], [1.02, 4160]]) for (let k = 0; k < 3; k++) mix(o, make(0.04, t => Math.sin(TAU * f * t) * Math.sin((Math.PI * t) / 0.04) ** 2), 0.8 + 0.1 * k, at + k * 0.058); return done(o, 0.5, 0.02); },
  // ---------- Ar ----------
  vento: () => {
    // Fecha sobre si mesmo: o fim entra por baixo do começo.
    const sec = 11, over = 2, x = filter(noise(sec + over, 91), 'low', t => 330 + 170 * Math.sin(TAU * t / 5.5) + 90 * Math.sin(TAU * t / 2.75 + 1), 0.9), y = filter(noise(sec + over, 92), 'band', t => 900 + 380 * Math.sin(TAU * t / 11), 1.2);
    mix(x, y, 0.28);
    const n = sec * RATE, m = over * RATE, o = x.slice(0, n);
    for (let i = 0; i < m; i++) { const u = i / m; o[i] = x[i] * Math.sqrt(u) + x[n + i] * Math.sqrt(1 - u); }
    let p = 0; for (const v of o) p = Math.max(p, Math.abs(v)); return o.map(v => (v / p) * 0.8);
  },
  // ---------- Guerra ----------
  espada: () => clang([1830, 2710, 3650, 4480, 5320, 6350, 7400], 101, 0.2, 0.55),
  espada2: () => clang([1520, 2380, 3140, 4050, 5890, 6720], 111, 0.13, 0.45),
  seta: () => done(shape(filter(noise(0.34, 121), 'band', t => 900 + 2600 * Math.sin(Math.PI * Math.min(1, t / 0.34)), 2.2), t => Math.sin(Math.PI * Math.min(1, t / 0.34)) ** 1.5), 0.7),
  queda: () => done(mix(make(0.32, t => Math.sin(TAU * (62 * t + 1.6 * (1 - Math.exp(-t / 0.03)))) * hit(0.003, 0.07)(t)), shape(filter(noise(0.3, 122), 'low', 1100), hit(0.004, 0.05)), 1.5), 0.9, 0.05),
  viva: () => done(crowd(1.9, u => 1 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.15)), 131, 14), 0.8),
  grito: () => done(crowd(1.5, u => 0.85 + 0.35 * u, 151, 12), 0.8),
  desabar: () => { const o = new Float32Array(RATE * 1.8 | 0), r = rng(141); mix(o, shape(filter(noise(1.8, 142), 'low', t => 900 * Math.exp(-t / 0.6) + 120, 0.8), hit(0.02, 0.42)), 1.2); for (let i = 0; i < 26; i++) mix(o, modes(0.12, [[260 + r() * 900, 1, 0.018], [900 + r() * 1800, 0.6, 0.01]]), 0.15 + r() * 0.35, r() ** 1.6 * 1.3); return done(o, 0.9, 0.2); },
  // ---------- Percussão ----------
  canhao: () => { const o = make(2.4, t => Math.sin(TAU * (38 * t + 3.4 * (1 - Math.exp(-t / 0.05)))) * hit(0.002, 0.3)(t)); mix(o, shape(filter(noise(2.4, 143), 'low', t => 2600 * Math.exp(-t / 0.09) + 150, 0.7), t => hit(0.001, 0.12)(t) + 0.35 * Math.exp(-t / 0.7) * Math.min(1, t / 0.05)), 1.5); mix(o, shape(filter(noise(0.9, 145), 'band', t => 900 * Math.exp(-t / 0.3) + 380, 0.8), hit(0.002, 0.16)), 1.6); return done(o, 0.95, 0.3); },
  mosquete: () => done(mix(shape(filter(noise(0.6, 144), 'low', t => 5200 * Math.exp(-t / 0.05) + 420, 0.8), t => hit(0.0008, 0.035)(t) + 0.2 * Math.exp(-t / 0.16)), make(0.3, t => Math.sin(TAU * (95 * t + 1.2 * (1 - Math.exp(-t / 0.02)))) * hit(0.001, 0.05)(t)), 0.8), 0.85, 0.08),
  bombo: () => done(skin(make(0.9, t => Math.sin(TAU * (52 * t + 1.5 * (1 - Math.exp(-t / 0.045)))) * hit(0.002, 0.24)(t)), [[186, 0.6, 0.09], [312, 0.7, 0.065], [455, 0.7, 0.045], [640, 0.4, 0.03]], 1.4, 161), 0.95, 0.1),
  adufe: () => done(skin(mix(make(0.5, t => (Math.sin(TAU * (88 * t + 0.9 * (1 - Math.exp(-t / 0.03)))) + 0.4 * Math.sin(TAU * 171 * t) * Math.exp(-t / 0.05)) * hit(0.002, 0.12)(t)), shape(filter(noise(0.2, 162), 'high', 5200), hit(0.001, 0.035)), 0.13), [[296, 0.6, 0.07], [452, 0.5, 0.05], [690, 0.35, 0.035]], 0.7, 165), 0.9, 0.05),
  estalo: () => done(mix(modes(0.16, [[345, 1, 0.03], [610, 0.5, 0.02]]), shape(filter(noise(0.16, 163), 'band', 2600, 0.9), hit(0.0008, 0.022)), 0.8), 0.85, 0.04),
  soalhas: () => done(shape(filter(noise(0.14, 164), 'high', 6800), t => hit(0.002, 0.03)(t)), 0.5),
  // ---------- Interface ----------
  toque: () => done(modes(0.09, [[1250, 0.6, 0.009], [540, 1, 0.014]]), 0.6, 0.02),
  pousar: () => done(mix(make(0.35, t => Math.sin(TAU * (92 * t + 0.8 * (1 - Math.exp(-t / 0.02)))) * hit(0.002, 0.07)(t)), wood(330, 171, 0.8), 1.1), 0.9, 0.05),
  moeda: () => { const o = new Float32Array(RATE * 0.55 | 0); [[0, 3150], [0.075, 3820]].forEach(([at, f]) => mix(o, modes(0.45, [[f, 1, 0.1], [f * 1.51, 0.45, 0.06], [f * 2.14, 0.25, 0.04]]), 1, at)); return done(o, 0.6, 0.05); },
  // ---------- Instrumentos (nota da amostra no nome) ----------
  ...notes('viola', [43, 47, 51, 55, 59, 63, 67, 71, 75, 79, 83], f => pluck(f, f < 200 ? 3 : 2.2)),
  ...notes('flauta', [62, 66, 70, 74, 78, 82, 86], f => flute(f)),
  ...notes('coro', [43, 47, 51, 55, 59, 63, 67], f => choir(f)),
  ...notes('trompa', [45, 50, 55, 60], f => horn(f))
};
function notes(name: string, list: number[], f: (hz: number) => Float32Array): Record<string, () => Float32Array> {
  return Object.fromEntries(list.map(m => [name + m, () => f(440 * 2 ** ((m - 69) / 12))]));
}
/** Eco de igreja, para a sala de convolução: dois canais de ruído que se apaga, cada vez mais escuro. */
export function echo(sec = 1.7): [Float32Array, Float32Array] {
  return [201, 202].map(s => shape(filter(noise(sec, s), 'low', t => 5200 * Math.exp(-t / 0.55) + 500, 0.6), t => Math.exp(-t / (sec / 5.2)) * Math.min(1, t / 0.012))) as [Float32Array, Float32Array];
}
