import { Vector3, Matrix } from '@babylonjs/core';
import { Builder, C, v, RGB, tag } from './builder';
import { Rng } from './noise';

/** Cores das portadas e portas (madeira pintada): verde, castanho, azul, sangue de boi. */
const SHUTTERS: RGB[] = [
  tag([0.2, 0.42, 0.28], 'madeira'), tag([0.42, 0.27, 0.16], 'madeira'),
  tag([0.2, 0.34, 0.56], 'madeira'), tag([0.5, 0.16, 0.12], 'madeira')
];
const DOOR: RGB = tag([0.4, 0.26, 0.15], 'madeira');
const SOFFIT: RGB = tag([0.38, 0.26, 0.17], 'madeira');
const GLASS: RGB = [0.1, 0.11, 0.13];
const TILE_END: RGB = [0.46, 0.22, 0.13];
const GREY: RGB = [0.62, 0.62, 0.6];

export interface HouseSpec {
  x: number; z: number; y: number; rot: number;
  w: number; d: number; h: number; rh: number;
  trim: RGB; shutter: RGB; chimney: number | null; storeys: number; seed: number;
}

/** Sorteia uma casa alentejana (as mesmas medidas servem ao modelo detalhado e ao simples). */
export function houseSpec(rng: Rng, x: number, z: number, y: number, rot: number, trims: [RGB, number][], w?: number, d?: number, h?: number): HouseSpec {
  const W = w ?? rng.range(6, 9), D = d ?? rng.range(6.5, 8.5), Hh = h ?? rng.range(3.6, 6.2);
  let t = rng.next() * trims.reduce((a, q) => a + q[1], 0), k = 0;
  while (k < trims.length - 1 && (t -= trims[k][1]) > 0) k++;
  const trim = trims[k][0];
  return {
    x, z, y, rot, w: W, d: D, h: Hh, rh: rng.range(1.3, 2.0), trim,
    shutter: SHUTTERS[Math.floor(rng.next() * SHUTTERS.length)],
    chimney: rng.next() < 0.75 ? (rng.next() - 0.5) * W * 0.6 : null,
    storeys: Hh > 5.2 ? 2 : 1, seed: Math.floor(rng.next() * 1e6)
  };
}

/**
 * Casa alentejana com pormenor: paredes caiadas, barra e cunhais pintados, cimalha,
 * telhado com espessura, beirado e cumeeira, janelas com molduras e portadas, porta com soleira
 * e chaminé alentejana com chapéu.
 */
export function houseDetailed(b: Builder, s: HouseSpec) {
  const { w, d, h, rh, trim } = s;
  const rng = new Rng(s.seed);
  const ca = Math.cos(s.rot), sa = Math.sin(s.rot);
  const P = (lx: number, ly: number, lz: number) => v(s.x + lx * ca + lz * sa, s.y + ly, s.z - lx * sa + lz * ca);
  const t = 0.2; // espessura do telhado
  // Paredes (entram 2 m no chão por causa do declive) e barra.
  b.box(P(0, (h - t * 0.5) / 2 - 1, 0), v(w, h - t * 0.5 + 2, d), C.cal, s.rot, 0.03);
  b.box(P(0, 0.45, 0), v(w + 0.08, 0.9, d + 0.08), trim, s.rot);
  // Cunhais (esquinas pintadas) e cimalha branca saliente no alto da parede.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(P(sx * (w / 2 - 0.16), h / 2, sz * (d / 2 - 0.16)), v(0.38, h, 0.38), trim, s.rot);
  b.box(P(0, h - 0.32, 0), v(w + 0.16, 0.26, d + 0.16), C.cal, s.rot);

  roof(b, P(0, h, 0), s.rot, w, d, rh, t);

  // Fachada da rua (-z): porta e janelas; traseira (+z): janelas.
  const n = Math.max(1, Math.min(3, Math.floor((w - 1) / 2.6)));
  const slots = (k: number) => Array.from({ length: k }, (_, i) => -w / 2 + (w / k) * (i + 0.5));
  const front = slots(n + 1);
  const doorAt = Math.floor(rng.next() * front.length);
  front.forEach((fx, i) => {
    if (i === doorAt) door(b, P, s.rot, fx, -d / 2, -1, trim);
    else windowAt(b, P, s.rot, fx, 1.7, -d / 2, -1, trim, s.shutter);
    if (s.storeys > 1) windowAt(b, P, s.rot, fx, h - 1.5, -d / 2, -1, trim, s.shutter);
  });
  for (const fx of slots(Math.max(1, n - 1))) {
    windowAt(b, P, s.rot, fx, 1.9, d / 2, 1, trim, s.shutter);
    if (s.storeys > 1) windowAt(b, P, s.rot, fx, h - 1.5, d / 2, 1, trim, s.shutter);
  }
  // Chaminé alentejana: corpo largo, aberturas escuras e chapéu.
  if (s.chimney !== null) {
    const cx = s.chimney;
    const base = h + rh - 0.4;
    b.box(P(cx, base + 0.9, 0.9), v(1.4, 2.4, 1.1), C.cal, s.rot);
    b.box(P(cx, base + 2.0, 0.9), v(1.46, 0.35, 1.16), C.cal, s.rot);
    b.box(P(cx, base + 1.65, 0.9), v(1.0, 0.3, 1.18), GLASS, s.rot);
    b.box(P(cx, base + 2.35, 0.9), v(1.7, 0.14, 1.4), C.cal, s.rot);
  }
}

/** Versão leve para longe: caixa, barra e telhado simples. */
export function houseSimple(b: Builder, s: HouseSpec) {
  const ca = Math.cos(s.rot), sa = Math.sin(s.rot);
  b.box(v(s.x, s.y + s.h / 2 - 1, s.z), v(s.w, s.h + 2, s.d), C.cal, s.rot, 0.03);
  b.box(v(s.x, s.y + 0.45, s.z), v(s.w + 0.08, 0.9, s.d + 0.08), s.trim, s.rot);
  b.gable(v(s.x, s.y + s.h, s.z), s.w + 0.6, s.d + 0.9, s.rh, C.telha, s.rot);
  if (s.chimney !== null) b.box(v(s.x + s.chimney * ca, s.y + s.h + s.rh + 0.6, s.z - s.chimney * sa), v(1.4, 2.6, 1.1), C.cal, s.rot);
}

/**
 * Telhado de duas águas com espessura, beirado saliente e cumeeira.
 * pos = centro no topo das paredes; x local ao longo da cumeeira.
 */
export function roof(b: Builder, pos: Vector3, rot: number, w: number, d: number, rh: number, t = 0.2, oe = 0.5, og = 0.3, ends: RGB = C.cal) {
  const m = Builder.mat(pos, new Vector3(1, 1, 1), rot);
  const X = w / 2 + og, Z = d / 2 + oe, tan = rh / (d / 2), yE = rh - Z * tan;
  const S = Math.hypot(Z, rh - yE); // comprimento da água
  for (const sz of [-1, 1]) {
    const out = new Vector3(0, 1, sz * tan).normalize();
    // Água (telha), por baixo (beiral de madeira), frente do beirado e cutelos.
    b.poly([v(-X, yE, sz * Z), v(X, yE, sz * Z), v(X, rh, 0), v(-X, rh, 0)], out, C.telha, m, [0, 0, 2 * X, 0, 2 * X, S, 0, S]);
    b.poly([v(-X, yE - t, sz * Z), v(X, yE - t, sz * Z), v(X, rh - t, 0), v(-X, rh - t, 0)], out.scale(-1), SOFFIT, m);
    b.poly([v(-X, yE, sz * Z), v(X, yE, sz * Z), v(X, yE - t, sz * Z), v(-X, yE - t, sz * Z)], new Vector3(0, 0, sz), TILE_END, m);
    for (const sx of [-1, 1]) b.poly([v(sx * X, yE, sz * Z), v(sx * X, rh, 0), v(sx * X, rh - t, 0), v(sx * X, yE - t, sz * Z)], new Vector3(sx, 0, 0), TILE_END, m);
  }
  // Empenas na parede.
  for (const sx of [-1, 1]) b.poly([v(sx * w / 2, -t * 0.5, -d / 2), v(sx * w / 2, -t * 0.5, d / 2), v(sx * w / 2, rh - t * 0.9, 0)], new Vector3(sx, 0, 0), ends, m, undefined, 0.02);
  // Cumeeira de telhas de canudo.
  const ridge = Vector3.TransformCoordinates(v(0, rh + 0.06, 0), m);
  b.cylinderR(ridge, 0.42, 2 * X + 0.1, C.telha, 8, rot, 0, Math.PI / 2);
}

function windowAt(b: Builder, P: (x: number, y: number, z: number) => Vector3, rot: number, x: number, y: number, z: number, side: number, trim: RGB, shutter: RGB) {
  const o = side * 0.04;
  b.box(P(x, y, z + o), v(1.35, 1.55, 0.1), trim, rot);                    // moldura pintada
  b.box(P(x, y + 0.05, z + o * 2), v(0.85, 1.1, 0.1), GLASS, rot);         // vão escuro
  b.box(P(x, y - 0.82, z + o * 2.5), v(1.5, 0.14, 0.24), GREY, rot);       // peitoril de granito
  for (const sx of [-1, 1]) b.box(P(x + sx * 0.98, y + 0.05, z + o * 2), v(0.5, 1.12, 0.07), shutter, rot); // portadas abertas
}

function door(b: Builder, P: (x: number, y: number, z: number) => Vector3, rot: number, x: number, z: number, side: number, trim: RGB) {
  const o = side * 0.04;
  b.box(P(x, 1.25, z + o), v(1.6, 2.6, 0.1), trim, rot);
  b.box(P(x, 1.15, z + o * 2), v(1.1, 2.3, 0.1), DOOR, rot);
  b.box(P(x, 0.08, z + side * 0.3), v(1.7, 0.16, 0.6), GREY, rot);        // soleira
}

export { Matrix };
