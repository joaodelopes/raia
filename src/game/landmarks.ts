import { Vector3, type Mesh, type Scene } from '@babylonjs/core';
import { Builder, C, tag, v, type RGB } from '../builder';
import type { Look } from '../look';
import { kitRef } from '../models';

import type { Vec2 } from '../sim/game';
import type { Terrain } from '../terrain';
import type { Vegetation } from '../vegetation';
import { bulwark, CORDON, EARTH, edgesOf, FACE, FLANK, GRASS, QUOIN, STONE, THICK } from './bastions';

type Ground = (x: number, z: number) => number;
const I = Builder.mat(v(0, 0, 0), v(1, 1, 1)), UP = v(0, 1, 0);

// ---------- Forte em estrela ----------

/** Meio lado do quadrado (m), quanto o bico de um baluarte sai do canto e largura do terrapleno por trás do parapeito. */
const HALF = 27, POINT = 17, WALK = 7;

/** Quadrado com um baluarte pentagonal em cada canto, visto de cima (no sentido dos ponteiros do relógio ou não, tanto faz). */
function star(): Vec2[] {
  const out: Vec2[] = [];
  for (let k = 0; k < 4; k++) {
    const c = Math.round(Math.cos(k * Math.PI / 2)), s = Math.round(Math.sin(k * Math.PI / 2));
    for (const [x, z] of [[HALF, HALF - 11], [HALF + 7.5, HALF - 9.5], [HALF + POINT, HALF + POINT], [HALF - 9.5, HALF + 7.5], [HALF - 11, HALF]]) out.push({ x: x * c - z * s, z: x * s + z * c });
  }
  return out;
}

export interface Fort { mesh: Mesh; top: number; guns: { x: number; y: number; z: number; yaw: number }[] }

/** Um forte abaluartado como o de Santa Luzia (1641 a 1648): escarpas em talude, terrapleno, pátio e porta virada para a praça (`rot`). */
export function starFort(scene: Scene, look: Look, at: Vec2, rot: number, ground: Ground, veg: Vegetation): Fort {
  const c = Math.cos(rot), s = Math.sin(rot), turn = (p: Vec2): Vec2 => ({ x: p.x * c + p.z * s, z: p.z * c - p.x * s }), g: Ground = (x, z) => ground(x + at.x, z + at.z);
  const P = star().map(turn), b = new Builder();
  let high = -Infinity, low = Infinity;
  for (const p of P) for (const k of [0, 0.5, 1]) { const h = g(p.x * k, p.z * k); high = Math.max(high, h); low = Math.min(low, h); }
  const T = Math.max(high + 2.4, low + 7), edges = edgesOf(P), guns: Fort['guns'] = [];
  // Em cada canto: flanco, face, face, flanco e, por fim, a cortina até ao canto seguinte.
  edges.forEach((e, k) => { const n = k % 5; e.face = n === 1 || n === 2; e.holes = n === 4 ? [0.25, 0.75] : e.face ? FACE : FLANK; });
  bulwark(b, edges, [0, 1, 2, 3].flatMap(k => [0, 1, 2].map(n => [edges[k * 5 + n], edges[k * 5 + n + 1]] as [typeof edges[0], typeof edges[0]])), T, g);
  // Terrapleno: do parapeito até ao pátio, com um muro para dentro.
  const V = (p: Vec2, y: number) => v(p.x, y, p.z), r = HALF - WALK, yard = [[r, r], [-r, r], [-r, -r], [r, -r]].map(([x, z]) => turn({ x, z }));
  for (let k = 0; k < 4; k++) {
    const q = P.slice(k * 5, k * 5 + 5), a = yard[k], n = yard[(k + 1) % 4], next = P[((k + 1) * 5) % 20], m = { x: (a.x + n.x) / 2, z: (a.z + n.z) / 2 }, len = Math.hypot(m.x, m.z);
    for (let i = 0; i < 4; i++) b.poly([V(a, T), V(q[i], T), V(q[i + 1], T)], UP, i === 1 || i === 2 ? GRASS : EARTH, I);
    b.poly([V(a, T), V(q[4], T), V(next, T), V(n, T)], UP, EARTH, I);
    const N = 8;
    for (let i = 0; i < N; i++) {
      const p0 = { x: a.x + (n.x - a.x) * i / N, z: a.z + (n.z - a.z) * i / N }, p1 = { x: a.x + (n.x - a.x) * (i + 1) / N, z: a.z + (n.z - a.z) * (i + 1) / N };
      b.poly([V(p0, g(p0.x, p0.z) - 0.6), V(p1, g(p1.x, p1.z) - 0.6), V(p1, T), V(p0, T)], v(-m.x / len, 0, -m.z / len), i % 2 ? STONE : QUOIN, I);
    }
    // Rampa para subir as peças, encostada ao muro.
    const u = { x: (n.x - a.x) / (2 * r), z: (n.z - a.z) / (2 * r) }, w = { x: -m.x / len, z: -m.z / len }, R = (s: number, d: number): Vec2 => ({ x: a.x + u.x * s + w.x * d, z: a.z + u.z * s + w.z * d });
    const lo = R(16, 0), lo2 = R(16, 3.2), y0 = g(lo.x, lo.z) - 0.2, hi = R(4, 0), hi2 = R(4, 3.2), y1 = g(hi2.x, hi2.z) - 0.6;
    b.poly([V(hi, T), V(hi2, T), V(lo2, y0), V(lo, y0)], UP, EARTH, I);
    b.poly([V(hi2, T), V(hi2, y1), V(lo2, y0)], v(w.x, 0, w.z), STONE, I);
    b.poly([V(hi, T), V(hi2, T), V(hi2, y1), V(hi, y1)], v(-u.x, 0, -u.z), STONE, I);
  }
  // Porta de cantaria na cortina virada para a vila, com ponte sobre o fosso.
  const gate = edges[4], y = g((gate.a.x + gate.t.x * gate.len / 2), (gate.a.z + gate.t.z * gate.len / 2)), yaw = Math.atan2(gate.n.x, gate.n.z), out = (s: number, d: number, h: number) => v(gate.a.x + gate.t.x * (gate.len / 2 + s) + gate.n.x * d, h, gate.a.z + gate.t.z * (gate.len / 2 + s) + gate.n.z * d);
  b.box(out(0, 0.9, y + 3), v(7.4, 7, 1.8), QUOIN, yaw);
  b.box(out(0, 1.9, y + 1.9), v(3.2, 4.2, 0.3), [0.16, 0.1, 0.07], yaw);
  for (const k of [-1, 1]) b.box(out(k * 2.35, 1.95, y + 2.6), v(0.9, 6, 0.6), CORDON, yaw);
  b.box(out(0, 1.95, y + 5.2), v(6.4, 0.7, 0.8), CORDON, yaw);
  b.boxR(out(0, 1.6, y + 7), v(4.6, 0.6, 1.3), CORDON, yaw, 0, 0);
  b.box(out(0, 6.2, y + 0.12), v(3.2, 0.35, 9), tag([0.62, 0.45, 0.28], 'madeira'), yaw);
  const mesh = b.build('forte_estrela', scene);
  mesh.isPickable = false; mesh.position.set(at.x, 0, at.z);
  look.addCaster(mesh); look.addReceiver(mesh);
  // Guaritas nos bicos e uma peça em cada face.
  const K = kitRef.edif?.index('guarita') ?? -1;
  for (let k = 0; k < 4; k++) {
    const tip = P[k * 5 + 2], d = Math.hypot(tip.x, tip.z), o = { x: tip.x / d, z: tip.z / d };
    if (kitRef.edif && K >= 0) {
      const w = kitRef.edif.single(K, C.barraAzul, scene, `guarita_forte_${k}`);
      w.isPickable = false; w.parent = mesh; w.position.set(tip.x - o.x * 0.5, T - 1.5, tip.z - o.z * 0.5); w.rotation.y = Math.atan2(o.x, o.z);
      look.addCaster(w);
    }
    for (const n of [1, 2]) { const e = edges[k * 5 + n], u = e.len / 2; guns.push({ x: at.x + e.a.x + e.t.x * u - e.n.x * (THICK + 0.6), y: T + 0.05, z: at.z + e.a.z + e.t.z * u - e.n.z * (THICK + 0.6), yaw: Math.atan2(e.n.x, e.n.z) }); }
    veg.clearAround(at.x + tip.x * 0.7, at.z + tip.z * 0.7, 24);
  }
  veg.clearAround(at.x, at.z, 46);
  return { mesh, top: T, guns };
}

// ---------- Aqueduto ----------

/** Distância entre pilares, largura deles, altura de cada andar de arcos e espessura (m). */
const BAY = 8.4, PIER = 2.5, TIER = 7.7, DEEP = 2.2, BAND = 1.1;
const RUBBLE: RGB[] = [[0.6, 0.53, 0.41], [0.55, 0.49, 0.39], [0.64, 0.56, 0.44], [0.58, 0.5, 0.38]].map(c => tag(c as RGB, 'pedra'));
const DARK: RGB = tag([0.4, 0.36, 0.29], 'pedra'), LIME: RGB = tag([0.82, 0.76, 0.65], 'cal');

/**
 * Um aqueduto de arcos em andares, como o da Amoreira em Elvas (1529 a 1622): a água vai quase de nível de `path[0]` ao
 * fim, e os pilares descem até ao chão que houver, com contrafortes redondos onde são altos. Devolve a que distância está dele um ponto
 * e as clareiras de que precisa.
 */
export function aqueduct(scene: Scene, look: Look, path: Vec2[], terrain: Terrain, fine: boolean): { near: (x: number, z: number) => number; spots: { x: number; z: number; r: number }[] } {
  const last = path[path.length - 1], g = (p: Vec2) => terrain.heightAt(p.x, p.z), end = Math.min(g(path[0]), g(last)) + 4.4, o = path[0], b = new Builder(), S = fine ? 9 : 5, spots = [{ x: last.x, z: last.z, r: 16 }];
  let run = 0;
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k], q = path[k + 1], len = Math.hypot(q.x - a.x, q.z - a.z), t = { x: (q.x - a.x) / len, z: (q.z - a.z) / len }, n = { x: t.z, z: -t.x }, yaw = Math.atan2(n.x, n.z), N = Math.round(len / BAY), L = len / N;
    const at = (s: number, d = 0): Vec2 => ({ x: a.x + t.x * s + n.x * d, z: a.z + t.z * s + n.z * d }), V = (s: number, y: number, d: number) => { const p = at(s, d); return v(p.x - o.x, y, p.z - o.z); };
    const deck = (s: number) => end + 0.6 - (0.6 * (run + s)) / 700, F = v(n.x, 0, n.z), B = v(-n.x, 0, -n.z);
    for (let i = 0; i <= N; i++) {
      const s = i * L, p = at(s), top = deck(s), foot = Math.min(g(at(s, 1.6)), g(at(s, -1.6))) - 1, h = top - foot, c = RUBBLE[(i * 7 + k) % 4];
      if (i || !k) {
        // Pilar: mais grosso a cada andar para baixo.
        for (let y = top, j = 0; y > foot; y -= TIER, j++) { const y0 = Math.max(foot, y - TIER), wide = 0.35 * j; b.box(v(p.x - o.x, (y + y0) / 2, p.z - o.z), v(PIER + wide * 0.5, y - y0, DEEP + wide), y0 === foot ? DARK : c, yaw); }
        if (h > 11) for (const d of [-1, 1]) {
          const r = 2.5 + h * 0.035, up = h - TIER * 0.9, w = V(s, foot + up / 2, d * (DEEP / 2 + 0.5));
          if (i % 2) { b.cylinder(w, r, up, c, fine ? 10 : 7, 0.86); b.cone(v(w.x, foot + up + 0.7, w.z), r * 0.9, 1.4, LIME, fine ? 10 : 7); }
          else { b.boxR(w, v(PIER * 0.9, up, 2), c, yaw, 0, 0); b.boxR(v(w.x, foot + up, w.z), v(PIER * 0.9, 1, 1.9), LIME, yaw, d * 0.7, 0); }
        }
        spots.push({ ...p, r: 8 });
      }
      if (i === N) continue;
      // Arcos: um por andar, enquanto couberem acima do chão; em baixo de tudo, só o muro.
      const m = s + L / 2, R = (L - PIER) / 2, lowest = Math.min(g(at(s + 1)), g(at(m)), g(at(s + L - 1)));
      for (let j = 0, y = deck(m); y - BAND > lowest; j++, y -= TIER) {
        const crown = y - BAND, base = Math.max(lowest - 1, y - TIER), col = RUBBLE[(i * 3 + j * 5 + k) % 4], D = DEEP / 2, Y = (e: number) => (j ? y : deck(e));
        if (crown - lowest < 1.6) { for (const [d, f] of [[D, F], [-D, B]] as const) b.poly([V(s, base, d), V(s + L, base, d), V(s + L, Y(s + L), d), V(s, Y(s), d)], f, col, I); break; }
        const arc = Array.from({ length: S + 1 }, (_, e) => { const w = Math.PI * (1 - e / S); return [m + Math.cos(w) * R, crown - R + Math.sin(w) * R] as const; });
        for (let e = 0; e < S; e++) {
          const [s0, y0] = arc[e], [s1, y1] = arc[e + 1];
          for (const [d, f] of [[D, F], [-D, B]] as const) b.poly([V(s0, y0, d), V(s1, y1, d), V(s1, Y(s1), d), V(s0, Y(s0), d)], f, col, I);
          b.poly([V(s0, y0, D), V(s1, y1, D), V(s1, y1, -D), V(s0, y0, -D)], v(0, crown - R - y0 - 0.1, 0).add(v(t.x * (m - (s0 + s1) / 2), 0, t.z * (m - (s0 + s1) / 2))), DARK, I);
        }
        // Friso de cada andar; em cima, a caleira por onde corre a água.
        if (j) b.box(V(m, y + 0.05, 0), v(L, 0.4, DEEP + 0.5), LIME, yaw);
      }
      const tilt = Math.atan2(deck(s + L) - deck(s), L);
      b.boxR(V(m, deck(m) + 0.35, 0), v(L + 0.05, 0.75, DEEP * 0.8), RUBBLE[(i + k) % 4], yaw, 0, -tilt);
      b.boxR(V(m, deck(m) + 0.82, 0), v(L + 0.05, 0.24, DEEP * 0.95), LIME, yaw, 0, -tilt);
    }
    run += len;
  }
  // Na vila, a água cai num chafariz ao pé da casa da água.
  const y = g(last), yaw = Math.atan2(last.x - path[path.length - 2].x, last.z - path[path.length - 2].z), f = v(Math.sin(yaw), 0, Math.cos(yaw)), from = (d: number, h: number) => v(last.x - o.x + f.x * d, y + h, last.z - o.z + f.z * d);
  b.box(from(2.4, (end - y + 2) / 2 - 0.5), v(5.4, end - y + 3, 5), tag([0.96, 0.93, 0.86], 'cal'), yaw);
  b.box(from(2.4, end - y + 2.1), v(6, 0.5, 5.6), LIME, yaw);
  b.cone(from(2.4, end - y + 3.6), 5.6, 2.8, tag([0.78, 0.36, 0.2], 'telha'), 4);
  b.box(from(7.2, 0.35), v(5.6, 1.3, 4), CORDON, yaw);
  b.box(from(7.2, 0.95), v(4.8, 0.16, 3.2), [0.2, 0.55, 0.72], yaw);
  const mesh = b.build('aqueduto', scene);
  mesh.isPickable = false; mesh.position.set(o.x, 0, o.z);
  look.addCaster(mesh); look.addReceiver(mesh);
  return { spots, near: (x, z) => Math.min(...path.slice(1).map((q, k) => {
    const a = path[k], dx = q.x - a.x, dz = q.z - a.z, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a.x - dx * u, z - a.z - dz * u);
  })) - DEEP };
}
