import type { Vec2 } from './game';
import type { Game } from './game';
import { AROUND, CELL, cellOf, keyOf, type Cell, type Lot } from './grid';
import { wallLinks } from './walls';

/**
 * Baluartes em estrela: uma ponta de lança encostada à muralha por fora, com flancos que batem o pano ao lado.
 * O jogador só escolhe o sítio: o rumo e o encaixe saem do desenho da muralha, seja a direito, na diagonal ou num canto.
 */
export const BASTION = {
  half: 2.35,       // meia largura (quadrados), de flanco a flanco
  flank: 1.75,      // até onde vão os flancos
  tip: 4.7,         // onde fica a ponta
  reach: 5          // quadrados de muralha que se veem para cada lado
};

/** Lote de um baluarte: além do lote normal, os quadrados que ocupa e onde a muralha passa em cada ponta. */
export interface BastionLot extends Lot { cells: number[]; back: [number, number] }

/** Contorno de um baluarte, em quadrados a contar do pano onde encosta: [ao lado, para fora]. */
export const outline = (back: readonly [number, number]): [number, number][] => {
  const { half: w, flank: f, tip } = BASTION;
  return [[0, 0], [-w, back[0]], [-w, f], [0, tip], [w, f], [w, back[1]]];
};
const inside = (poly: [number, number][], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Por onde passa a muralha a `half` quadrados do pano, para cada lado; null se acabar ou der a volta antes disso. */
function wings(at: ReadonlySet<number>, c: Cell, u: [number, number]): [number, number] | null {
  const links = wallLinks(at, ...c);
  if (links.length !== 2) return null;
  const out: (number | null)[] = [null, null];
  for (const first of links) {
    let prev: Cell = c, cell: Cell = [c[0] + first[0], c[1] + first[1]], pl = 0, pd = 0;
    for (let n = 0; n < BASTION.reach; n++) {
      const di = cell[0] - c[0], dj = cell[1] - c[1], l = di * -u[1] + dj * u[0], d = di * u[0] + dj * u[1];
      if (d > 0.75) return null; // a muralha vem para a frente: não há campo de tiro
      const side = l < 0 ? 0 : 1;
      if (Math.abs(l) >= BASTION.half) { const k = (BASTION.half - Math.abs(pl)) / (Math.abs(l) - Math.abs(pl)); if (out[side] !== null) return null; out[side] = pd + (d - pd) * k; break; }
      pl = l; pd = d;
      const next = wallLinks(at, ...cell).map(([a, b]): Cell => [cell[0] + a, cell[1] + b]).filter(q => q[0] !== prev[0] || q[1] !== prev[1]);
      if (next.length !== 1) return null;
      prev = cell; cell = next[0];
    }
  }
  return out[0] === null || out[1] === null ? null : [out[0], out[1]];
}

const UNIT = AROUND.map(([a, b]): [number, number] => { const l = Math.hypot(a, b); return [a / l, b / l]; });

/** Baluarte encostado ao quadrado (i, j) da muralha, virado para o rumo r (um dos oito). */
export function bastionLot(g: Game, i: number, j: number, r: number): BastionLot | null {
  const u = UNIT[r], back = u && wings(g.walls.at, [i, j], u);
  if (!back) return null;
  const poly = outline(back), cells: number[] = [], n = Math.ceil(BASTION.tip);
  for (let a = i - n; a <= i + n; a++) for (let b = j - n; b <= j + n; b++) {
    const di = a - i, dj = b - j, k = keyOf(a, b);
    if (!g.walls.at.has(k) && inside(poly, di * -u[1] + dj * u[0], di * u[0] + dj * u[1])) cells.push(k);
  }
  const mid = 2.1 * CELL, p = g.grid.world(i * CELL + u[0] * mid, j * CELL + u[1] * mid);
  return { type: 'baluarte', i, j, r, hi: 0, hj: 0, ...p, rot: g.grid.rot + Math.atan2(-u[0], -u[1]), door: [i, j], cells, back };
}

/** O melhor baluarte para este quadrado de muralha: virado para fora e o mais direito possível. */
export function bastionAt(g: Game, k: number, free: (l: BastionLot) => boolean): BastionLot | null {
  const [i, j] = cellOf(k), W = g.walls, closed = W.inner.size > 0;
  let best: BastionLot | null = null, bs = Infinity;
  for (let r = 0; r < UNIT.length; r++) {
    const l = bastionLot(g, i, j, r);
    if (!l || l.back[0] > 0.3 || l.back[1] > 0.3) continue;
    // Para fora: não pode cair dentro da vila; com a muralha ainda aberta, foge da Câmara.
    if (l.cells.some(q => W.inner.has(q))) continue;
    if (!closed && UNIT[r][0] * i + UNIT[r][1] * j < 0) continue;
    const s = Math.abs(l.back[0] - l.back[1]) + (l.back[0] + l.back[1]) * 0.1;
    if (s < bs && free(l)) { bs = s; best = l; }
  }
  return best;
}

/** Pontos do contorno no mundo, a partir da muralha (para desenhar). */
export const bastionShape = (g: Game, l: Pick<BastionLot, 'i' | 'j' | 'r' | 'back'>): Vec2[] => {
  const u = UNIT[l.r];
  return outline(l.back).map(([a, d]) => g.grid.world((l.i + a * -u[1] + d * u[0]) * CELL, (l.j + a * u[0] + d * u[1]) * CELL));
};
