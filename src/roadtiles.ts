import { Mesh, Scene, VertexData, type Material } from '@babylonjs/core';
import { CELL, cellOf, keyOf, type Grid } from './sim/grid';
import { hash2 } from './noise';

/** Meia-largura (m) do piso; o resto do quadrado é berma. */
export const HALF = 2.5;
const EDGE = CELL / 2, FADE = 0.3;
/** Linhas de vértices de um lado ao outro do quadrado (mais juntas no lancil) e, nas retas, ao comprido. */
const FINE = [-EDGE, -HALF - FADE, -HALF, -HALF + 0.4, -HALF + 1, 0, HALF - 1, HALF - 0.4, HALF, HALF + FADE, EDGE];
const ACROSS = FINE.slice(1, -1), ALONG = [-EDGE, -EDGE / 3, EDGE / 3, EDGE];
/** Quadrados por lado de cada malha. */
const CHUNK = 10;

interface Piece { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[]; paved: boolean }
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Cor do piso conforme a distância (m) à beira, para dentro. */
const ramp = (stops: [number, RGB][], d: number): RGB => {
  for (let k = 1; k < stops.length; k++) if (d <= stops[k][0]) return mix(stops[k - 1][1], stops[k][1], Math.max(0, (d - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0])));
  return stops[stops.length - 1][1];
};
/** Calçada: lancil escuro na beira e o meio mais gasto. Terra: trilhos das carroças e erva ao meio. */
const PAVED: [number, RGB][] = [[0, [0.7, 0.68, 0.64]], [0.4, [1, 0.98, 0.95]], [HALF, [1.12, 1.1, 1.06]]];
const DIRT: [number, RGB][] = [[0, [0.95, 0.95, 0.85]], [0.4, [0.96, 0.95, 0.9]], [1, [1.1, 1.08, 1.04]], [HALF, [0.94, 0.96, 0.83]]];
const TINT = { paved: [1.4, 1.27, 1.08] as RGB, dirt: [1.42, 1.72, 1.75] as RGB };

/**
 * Ruas da grelha: cada quadrado é um ladrilho que se liga aos vizinhos, por isso as retas são retas,
 * as esquinas são ângulos retos e os cruzamentos batem certo. Só se refaz o que mudou.
 */
export class RoadTiles {
  private cells = new Set<number>();
  private pieces = new Map<number, Piece>();
  private chunks = new Map<string, Mesh[]>();
  private dirty = new Set<number>();

  constructor(private scene: Scene, private grid: Grid, private mats: { paved: Material; dirt: Material },
    private height: (x: number, z: number) => number, private paved: (i: number, j: number) => boolean, private onMesh: (m: Mesh) => void) {}

  has(k: number) { return this.cells.has(k); }

  /** Põe a rede como `next` manda; devolve os quadrados novos. */
  set(next: Set<number>): number[] {
    const fresh = [...next].filter(k => !this.cells.has(k)), gone = [...this.cells].filter(k => !next.has(k));
    this.cells = new Set(next);
    for (const k of [...fresh, ...gone]) {
      const [i, j] = cellOf(k);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.dirty.add(keyOf(i + a, j + b));
    }
    return fresh;
  }

  /** O chão mexeu neste círculo: assenta outra vez as ruas. */
  touch(x: number, z: number, r: number) {
    const [ci, cj] = this.grid.cellAt(x, z), n = Math.ceil(r / CELL) + 1;
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) if (this.cells.has(keyOf(i, j))) this.dirty.add(keyOf(i, j));
  }

  /** Refaz as malhas dos quadrados que mudaram. */
  flush() {
    if (!this.dirty.size) return;
    const redo = new Set<string>();
    for (const k of this.dirty) {
      const [i, j] = cellOf(k);
      if (this.cells.has(k)) this.pieces.set(k, this.tile(i, j)); else if (!this.pieces.delete(k)) continue;
      redo.add(`${Math.floor(i / CHUNK)},${Math.floor(j / CHUNK)}`);
    }
    this.dirty.clear();
    for (const c of redo) {
      for (const m of this.chunks.get(c) ?? []) m.dispose();
      const [ci, cj] = c.split(',').map(Number), mine: Piece[] = [];
      for (let i = 0; i < CHUNK; i++) for (let j = 0; j < CHUNK; j++) { const p = this.pieces.get(keyOf(ci * CHUNK + i, cj * CHUNK + j)); if (p) mine.push(p); }
      this.chunks.set(c, [true, false].flatMap(paved => this.merge(mine.filter(p => p.paved === paved), paved)));
    }
  }

  private merge(parts: Piece[], paved: boolean): Mesh[] {
    if (!parts.length) return [];
    const vd = new VertexData(), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (const p of parts) {
      const n = pos.length / 3;
      for (const v of p.pos) pos.push(v);
      for (const v of p.nor) nor.push(v);
      for (const v of p.uv) uv.push(v);
      for (const v of p.col) col.push(v);
      for (const v of p.idx) idx.push(v + n);
    }
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.colors = col; vd.indices = idx;
    const m = new Mesh(paved ? 'ruas_calcada' : 'ruas_terra', this.scene);
    vd.applyToMesh(m);
    m.hasVertexAlpha = true;
    m.material = paved ? this.mats.paved : this.mats.dirt;
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.onMesh(m);
    return [m];
  }

  /** Distância (m) do ponto (u, v) do quadrado à beira do piso: positiva por dentro. */
  private depth(i: number, j: number): (u: number, v: number) => number {
    const on = (a: number, b: number) => this.cells.has(keyOf(i + a, j + b));
    const E = on(1, 0), O = on(-1, 0), N = on(0, 1), S = on(0, -1);
    const corner = [[1, 1, E && N], [1, -1, E && S], [-1, 1, O && N], [-1, -1, O && S]].filter(([a, b, both]) => both && !on(a as number, b as number)) as [number, number, boolean][];
    return (u, v) => {
      let d = HALF;
      if (!E) d = Math.min(d, HALF - u);
      if (!O) d = Math.min(d, HALF + u);
      if (!N) d = Math.min(d, HALF - v);
      if (!S) d = Math.min(d, HALF + v);
      for (const [a, b] of corner) d = Math.min(d, Math.max(HALF - a * u, HALF - b * v)); // canto de relva entre duas ruas
      return d;
    };
  }

  private tile(i: number, j: number): Piece {
    const on = (a: number, b: number) => this.cells.has(keyOf(i + a, j + b));
    const alongV = on(0, 1) && on(0, -1) && !on(1, 0) && !on(-1, 0), alongU = on(1, 0) && on(-1, 0) && !on(0, 1) && !on(0, -1);
    const U = alongV ? ACROSS : alongU ? ALONG : FINE, V = alongU ? ACROSS : alongV ? ALONG : FINE;
    const depth = this.depth(i, j), paved = this.paved(i, j), tint = paved ? TINT.paved : TINT.dirt, size = paved ? 4.5 : 6;
    const p: Piece = { pos: [], nor: [], uv: [], col: [], idx: [], paved }, w = U.length, alpha: number[] = [];
    V.forEach((v, b) => U.forEach((u, a) => {
      const gx = i * CELL + u, gz = j * CELL + v, { x, z } = this.grid.world(gx, gz), d = depth(u, v);
      const al = paved ? Math.max(0, Math.min(1, 1 + d / FADE)) : Math.max(0, Math.min(1, (d + FADE) / (FADE + 0.4)));
      const c = ramp(paved ? PAVED : DIRT, d), k = 0.95 + 0.1 * hash2(Math.round(gx / CELL), Math.round(gz / CELL), 5);
      p.pos.push(x, this.height(x, z), z);
      p.uv.push(gx / size, gz / size); // as pedras alinham com a rua
      p.col.push(c[0] * k * tint[0], c[1] * k * tint[1], c[2] * k * tint[2], al);
      alpha.push(al);
      if (a && b) {
        const q = b * w + a, o = [q - w - 1, q - w, q - 1, q];
        if (o.some(n => alpha[n] > 0)) p.idx.push(o[0], o[1], o[2], o[1], o[3], o[2]);
      }
    }));
    VertexData.ComputeNormals(p.pos, p.idx, p.nor);
    let up = 0;
    for (let n = 1; n < p.nor.length; n += 3) up += p.nor[n];
    if (up < 0) for (let n = 0; n < p.nor.length; n++) p.nor[n] = -p.nor[n];
    return p;
  }
}
