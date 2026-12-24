import type { Vec2 } from './game';
import { BUILDINGS, type BuildingType } from './data';

/** Lado (m) de cada quadrado da grelha: uma rua ocupa um, uma casa ocupa 3 × 3. */
export const CELL = 7;
export type Cell = [number, number];

const OFF = 2048, SPAN = 4096;
/** Número único de um quadrado (é assim que as ruas ficam gravadas). */
export const keyOf = (i: number, j: number) => (i + OFF) * SPAN + j + OFF;
export const cellOf = (k: number): Cell => [Math.floor(k / SPAN) - OFF, (k % SPAN) - OFF];
/** Os quatro lados, pela ordem das rotações: para onde olha a frente de um edifício com 0, 1, 2 ou 3 quartos de volta. */
export const SIDES: Cell[] = [[0, -1], [-1, 0], [0, 1], [1, 0]];
/** Os oito rumos: os quatro lados e as diagonais. */
export const AROUND: Cell[] = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Chão de um edifício na grelha. */
export interface Lot {
  type: BuildingType;
  /** Quadrado do meio e quartos de volta. */
  i: number; j: number; r: number;
  /** Quadrados para cada lado do meio, nos eixos da grelha. */
  hi: number; hj: number;
  /** Onde fica e para onde roda o modelo, no mundo. */
  x: number; z: number; rot: number;
  /** Quadrado de rua em frente à porta. */
  door: Cell;
  /** Os quadrados que ocupa, quando não é um retângulo (baluarte). */
  cells?: number[];
}

/**
 * Grelha da vila: um só xadrez para tudo, alinhado com a Casa da Câmara (que está no eixo do castelo).
 * O quadrado (0, 0) é o meio do lote da Câmara; a frente dela olha para o lado negativo de j.
 */
export class Grid {
  readonly x0: number; readonly z0: number;
  private c: number; private s: number;

  constructor(hall: Vec2 & { rot?: number }, type: BuildingType = 'camara') {
    this.rot = hall.rot ?? 0;
    this.c = Math.cos(this.rot); this.s = Math.sin(this.rot);
    const [, , ox, oz] = BUILDINGS[type].lot!;
    this.x0 = hall.x + ox * this.c + oz * this.s;
    this.z0 = hall.z - ox * this.s + oz * this.c;
  }
  readonly rot: number;

  /** Mundo para metros da grelha, e de volta. */
  local(x: number, z: number): [number, number] { const dx = x - this.x0, dz = z - this.z0; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  world(gx: number, gz: number): Vec2 { return { x: this.x0 + gx * this.c + gz * this.s, z: this.z0 - gx * this.s + gz * this.c }; }
  cellAt(x: number, z: number): Cell { const [gx, gz] = this.local(x, z); return [Math.round(gx / CELL), Math.round(gz / CELL)]; }
  center(i: number, j: number): Vec2 { return this.world(i * CELL, j * CELL); }

  /** Lote de um edifício com o meio no quadrado (i, j) e r quartos de volta. */
  lot(type: BuildingType, i: number, j: number, r: number): Lot {
    const def = BUILDINGS[type], [w, d, ox, oz] = def.lot!, side = ((r % 4) + 4) % 4;
    const [fi, fj] = SIDES[side], ca = -fj, sa = -fi; // cos e sen de r quartos de volta
    const p = this.world(i * CELL - (ox * ca + oz * sa), j * CELL - (oz * ca - ox * sa));
    const out = (d + 1) / 2, k = def.door ?? 0, hw = (w - 1) / 2, hd = (d - 1) / 2;
    return {
      type, i, j, r: side, hi: side % 2 ? hd : hw, hj: side % 2 ? hw : hd, ...p,
      rot: this.rot + ((side + (def.turn ?? 0)) * Math.PI) / 2,
      door: [i + fi * out + ca * k, j + fj * out - sa * k]
    };
  }
}

/** Quadrados de um lote. */
export function lotCells(l: Lot): number[] {
  if (l.cells) return l.cells;
  const out: number[] = [];
  for (let i = l.i - l.hi; i <= l.i + l.hi; i++) for (let j = l.j - l.hj; j <= l.j + l.hj; j++) out.push(keyOf(i, j));
  return out;
}
/** Fila de quadrados à frente de um lote (fica livre, para a rua). */
export function frontCells(l: Lot): number[] {
  const [fi, fj] = SIDES[l.r], n = fi ? l.hj : l.hi, d = (fi ? l.hi : l.hj) + 1, out: number[] = [];
  for (let k = -n; k <= n; k++) out.push(fi ? keyOf(l.i + fi * d, l.j + k) : keyOf(l.i + k, l.j + fj * d));
  return out;
}

/** Largo em frente à Câmara, de onde saem as ruas. */
export const HUB = keyOf(0, -2);
export const PLAZA = [-1, 0, 1].flatMap(i => [keyOf(i, -2), keyOf(i, -3)]);

export interface PathOptions {
  /** Peso de cada quadrado (1 = normal, Infinity = não passa). */
  cost(i: number, j: number): number;
  height?(i: number, j: number): number;
  /** Quantos quadrados vale cada curva: quanto mais, mais direitas são as ruas. */
  turn: number;
  /** Folga (quadrados) à volta do retângulo entre os dois pontos. */
  margin: number;
  /** Avança de tantos em tantos quadrados (nas estradas compridas). */
  stride?: number;
  /** Peso mais baixo que `cost` pode dar. */
  min?: number;
  /** Quadrados que só se atravessam a direito (uma porta na muralha): 1 = ao longo de i, 2 = ao longo de j, 0 = livre. */
  axis?(i: number, j: number): number;
  /** Também anda na diagonal (muralhas e gente a pé, não as ruas). */
  diagonal?: boolean;
  /** Quadrados de pedra: nem de esquina se lhes toca. */
  hard?: (i: number, j: number) => boolean;
}

/**
 * Caminho entre dois quadrados, em ângulos retos ou com diagonais (A* com o rumo no estado, para contar as curvas).
 * Sobe pelo lado mais suave: o peso cresce com o declive. Devolve todos os quadrados, do início ao fim.
 */
export function findPath(a: Cell, b: Cell, o: PathOptions): Cell[] | null {
  const n = o.stride ?? 1, min = o.min ?? 1, D = o.diagonal ? 8 : 4;
  const goal: Cell = [a[0] + Math.round((b[0] - a[0]) / n) * n, a[1] + Math.round((b[1] - a[1]) / n) * n];
  const m = Math.ceil(o.margin / n) * n;
  const i0 = Math.min(a[0], goal[0]) - m, j0 = Math.min(a[1], goal[1]) - m;
  const W = (Math.max(a[0], goal[0]) + m - i0) / n + 1, H = (Math.max(a[1], goal[1]) + m - j0) / n + 1;
  const N = W * H * D, G = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const Y = new Float32Array(W * H).fill(NaN), M = new Float32Array(W * H).fill(NaN), A = new Int8Array(W * H).fill(-1);
  const heap: number[] = [], F: number[] = [];
  const swap = (p: number, q: number) => { const k = heap[p], f = F[p]; heap[p] = heap[q]; F[p] = F[q]; heap[q] = k; F[q] = f; };
  const push = (k: number, f: number) => {
    let i = heap.length; heap.push(k); F.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= F[i]) break; swap(p, i); i = p; }
  };
  const pop = () => {
    const k = heap[0], e = heap.length - 1; swap(0, e); heap.pop(); F.pop();
    for (let i = 0; ;) { let s = i; const l = 2 * i + 1, r = l + 1; if (l < e && F[l] < F[s]) s = l; if (r < e && F[r] < F[s]) s = r; if (s === i) break; swap(s, i); i = s; }
    return k;
  };
  const at = (c: number): Cell => [i0 + (c % W) * n, j0 + Math.floor(c / W) * n];
  const est = (c: number) => {
    const [i, j] = at(c), u = Math.abs(i - goal[0]), v = Math.abs(j - goal[1]);
    return (D === 8 ? Math.max(u, v) + 0.414 * Math.min(u, v) : u + v) * min;
  };
  const y = (c: number) => { if (Number.isNaN(Y[c])) Y[c] = o.height ? o.height(...at(c)) : 0; return Y[c]; };
  const mult = (c: number) => {
    if (!Number.isNaN(M[c])) return M[c];
    return (M[c] = o.cost(...at(c)));
  };
  const stone = (c: number) => mult(c) === Infinity && o.hard!(...at(c));
  /** Pode-se entrar (ou sair) deste quadrado com o rumo e? */
  const straight = (c: number, e: number) => {
    if (!o.axis) return true;
    if (A[c] < 0) A[c] = o.axis(...at(c));
    return !A[c] || AROUND[e][A[c] - 1] !== 0 && e < 4;
  };
  const start = ((a[1] - j0) / n) * W + (a[0] - i0) / n, end = ((goal[1] - j0) / n) * W + (goal[0] - i0) / n;
  for (let d = 0; d < D; d++) { G[start * D + d] = 0; push(start * D + d, est(start)); }
  while (heap.length) {
    const q = pop();
    if (done[q]) continue;
    done[q] = 1;
    const c = Math.floor(q / D), d = q % D;
    if (c === end) {
      const path: Cell[] = [];
      for (let k = q; k >= 0; k = from[k]) {
        const p = at(Math.floor(k / D)), last = path[path.length - 1];
        // Com passo largo, os quadrados do meio também contam.
        if (last) for (let s = 1; s < n; s++) path.push([last[0] + Math.sign(p[0] - last[0]) * s, last[1] + Math.sign(p[1] - last[1]) * s]);
        path.push(p);
      }
      return path.reverse();
    }
    const ci = c % W, cj = Math.floor(c / W);
    for (let e = 0; e < D; e++) {
      const [di, dj] = AROUND[e], ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const t = nj * W + ni, k = t * D + e;
      if (done[k]) continue;
      const w = mult(t);
      if (w === Infinity || !straight(t, e) || !straight(c, e)) continue;
      // Na diagonal não se passa entre dois cantos tapados.
      if (e > 3 && mult(cj * W + ni) === Infinity && mult(nj * W + ci) === Infinity) continue;
      if (e > 3 && o.hard && (stone(cj * W + ni) || stone(nj * W + ci))) continue;
      const len = e > 3 ? 1.414 : 1, grade = Math.abs(y(t) - y(c)) / (n * CELL * len);
      const bend = e === d || c === start ? 0 : AROUND[d][0] * di + AROUND[d][1] * dj > 0 ? 0.5 : 1; // (45° custa metade)
      const g = G[q] + n * w * len * (1 + (grade / 0.16) ** 2) + bend * o.turn;
      if (g < G[k]) { G[k] = g; from[k] = q; push(k, g + est(t)); }
    }
  }
  return null;
}
