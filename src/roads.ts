import { Color3, Matrix, Mesh, Quaternion, Scene, StandardMaterial, Vector3, VertexData } from '@babylonjs/core';
import type { Terrain } from './terrain';
import type { Settlement, Gate } from './settlement';
import type { Look } from './look';
import { insidePoly } from './vegetation';
import { tex, texQuality } from './textures';
import { hash2 } from './noise';

type P = { x: number; z: number };

/** Percurso da Casa da Câmara a um edifício, amostrado, para os carregadores andarem por cima da estrada. */
export class Route {
  private len: number[] = [0];
  constructor(readonly pts: P[]) {
    for (let i = 1; i < pts.length; i++) this.len.push(this.len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  get length() { return this.len[this.len.length - 1]; }
  /** Posição e rumo à fração t do caminho (0 = Câmara, 1 = edifício). */
  at(t: number): { x: number; z: number; yaw: number } {
    const d = Math.max(0, Math.min(1, t)) * this.length;
    let a = 0, b = this.len.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.len[m] <= d) a = m; else b = m; }
    const p = this.pts[a], q = this.pts[b], f = (d - this.len[a]) / Math.max(0.01, this.len[b] - this.len[a]);
    return { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, yaw: Math.atan2(q.x - p.x, q.z - p.z) };
  }
}

/** Quadrícula (m) das estradas locais e das estradas reais (que atravessam o mapa todo). */
const CELL = 8, COARSE = 24;
const TRUNK_W = 5.4, BRANCH_W = 4.6;
/** Raio (m) à volta da Câmara onde as ruas são calcetadas. */
const PAVED = 130;
/** Altura (m) da estrada acima do chão. */
const LIFT = 0.24;
/** Do centro da Casa da Câmara ao fim dos degraus da porta (m). */
const HALL_FRONT = 7;

const keyOf = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

/** Porta de um edifício: ponto no chão e direção para fora. */
export interface Door { x: number; z: number; nx: number; nz: number; drawn?: boolean }
/** Chão ocupado por um edifício ou anexo (as ruas passam ao lado). */
export interface Plot { x: number; z: number; rot: number; hx: number; hz: number }
/** Um ramo da rede: da Casa da Câmara à porta de um edifício (ou, com id negativo, a uma porta da vila). */
interface Branch { id: number; door: Door; plots: Plot[]; cells: string[]; pts: P[]; meshes: Mesh[]; route: Route }

const inPlot = (o: Plot, x: number, z: number, m: number) => {
  const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z;
  return Math.abs(dx * c - dz * s) < o.hx + m && Math.abs(dx * s + dz * c) < o.hz + m;
};
interface Bridge { ax: number; az: number; bx: number; bz: number; hw: number; ya: number; yb: number; hump: number }

/**
 * Rede de ruas e estradas. As estradas reais ligam as portas de Marvão a Castelo de Vide e a Castela, e
 * entram pela vila até à Casa da Câmara; cada edifício novo liga a sua porta à rua mais próxima, por onde
 * a encosta deixa. Ao pé da Câmara as ruas são de calçada, mais longe de terra batida. Os caminhos
 * procuram a subida mais suave e aproveitam as estradas que já existem, como numa rede a sério.
 */
export class Roads {
  /** Estradas reais (linhas de pontos), para a gente e as sebes. */
  readonly trunks: P[][] = [];
  private nodes = new Map<string, P>();
  private trunkCells = new Set<string>();
  private marks = new Set<string>();
  private branches = new Map<number, Branch>();
  private bridges: Bridge[] = [];
  private laid = new Set<Mesh>();
  /** Que caminho desenhou cada quadrícula: os outros que passam por lá não a repetem. */
  private drawn = new Map<string, number>();
  private mat: StandardMaterial;
  private stoneMat: StandardMaterial;
  private paveMat: StandardMaterial;
  private home: Settlement;
  private hub: Door;
  /** Quadrículas da linha da muralha (as ruas só a passam nas portas) e do castelo. */
  private walled = new Set<string>();
  /** Muda sempre que a rede muda (a gente que passeia segue as ruas novas). */
  version = 0;
  /** Chão com terreiros dos edifícios (posto pela vista do jogo). */
  ground: (x: number, z: number) => number;
  /** Por onde passa uma estrada nova (cortar árvores e muros). */
  onPath?: (x: number, z: number, r: number) => void;

  constructor(private scene: Scene, private terrain: Terrain, private look: Look, private towns: Settlement[]) {
    this.home = towns[0];
    this.ground = (x, z) => terrain.heightAt(x, z);
    const m = new StandardMaterial('estrada', scene);
    m.diffuseTexture = tex('terra', scene);
    m.diffuseColor = new Color3(1.15, 1.1, 1.0);
    m.specularColor = Color3.Black();
    m.zOffset = -2;
    m.backFaceCulling = false;
    this.mat = m;
    const s = new StandardMaterial('ponte', scene);
    s.diffuseTexture = tex('pedra', scene);
    s.diffuseColor = new Color3(1.35, 1.22, 1.04);
    s.specularColor = Color3.Black();
    s.backFaceCulling = false;
    this.stoneMat = s;
    const c = new StandardMaterial('rua_calcada', scene);
    c.diffuseTexture = tex('calcada', scene);
    if (texQuality.high) { c.bumpTexture = tex('calcada_n', scene); c.bumpTexture.level = 0.9; }
    c.specularColor = Color3.Black();
    c.zOffset = -3;
    c.backFaceCulling = false;
    this.paveMat = c;

    const [mar, ...rest] = towns;
    const h = mar.hall, nx = -Math.sin(h.rot), nz = -Math.cos(h.rot);
    this.hub = { x: h.x + nx * HALL_FRONT, z: h.z + nz * HALL_FRONT, nx, nz };
    const W = mar.wall;
    for (let i = 0; i < W.length; i++) {
      const a = W[i], b = W[(i + 1) % W.length], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
      for (let k = 0; k <= n; k++) this.walled.add(keyOf(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n));
    }
    const gA = this.gateToward(mar, rest[0]?.center ?? mar.center);
    const east = { x: terrain.xMax - 40, z: mar.summit.z - 400 };
    const gE = this.gateToward({ ...mar, gates: mar.gates.length > 1 ? mar.gates.filter(g => g !== gA) : mar.gates }, east);
    if (rest[0]) {
      const gB = this.gateToward(rest[0], mar.center);
      this.trunk(gA, gB, gA, gB);
      const gW = rest[0].gates.find(g => g !== gB) ?? gB;
      this.trunk(gW, { x: terrain.xMin + 40, z: rest[0].center.z + 250 }, gW);
    }
    this.trunk(gE, east, gE);
    this.square({ x: this.hub.x + nx * 6, z: this.hub.z + nz * 6 }, 11);
    // Ruas direitas: da Câmara a cada porta da vila. Ficam para sempre, como as estradas reais.
    mar.gates.forEach((g, i) => {
      const id = -1 - i;
      this.build(id, { x: g.x - g.ox * 3, z: g.z - g.oz * 3, nx: -g.ox, nz: -g.oz }, []);
      for (const p of this.branches.get(id)?.route.pts ?? []) this.keep(p);
    });
  }

  private gateToward(t: Settlement, p: P): Gate {
    const dist = (g: Gate) => Math.hypot(g.x + g.ox * 60 - p.x, g.z + g.oz * 60 - p.z);
    return [...t.gates].sort((a, b) => dist(a) - dist(b))[0];
  }

  /** Há estrada (com uma folga de ~1,5 m) neste ponto? */
  near(x: number, z: number) { return this.marks.has(`${Math.floor(x / 2)},${Math.floor(z / 2)}`); }

  private keep(p: P) {
    const k = keyOf(p.x, p.z);
    if (!this.nodes.has(k)) this.nodes.set(k, p);
    this.trunkCells.add(k);
  }

  /** Ponto da rede mais próximo, até r metros. */
  nearest(x: number, z: number, r: number): P | null {
    const n = Math.ceil(r / CELL);
    let best: P | null = null, bd = r;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const p = this.nodes.get(keyOf(x + i * CELL, z + j * CELL)), d = p ? Math.hypot(p.x - x, p.z - z) : Infinity;
      if (d < bd) { bd = d; best = p!; }
    }
    return best;
  }

  /** Ruas da vila do jogador (da Câmara a cada edifício), para a gente passear. */
  lines(): P[][] { return [...this.branches.values()].map(b => b.route.pts); }

  /** Há uma estrada real a menos de r metros? (não se constrói em cima dela) */
  trunkNear(x: number, z: number, r: number) {
    const n = Math.ceil(r / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const k = keyOf(x + i * CELL, z + j * CELL);
      if (!this.trunkCells.has(k)) continue;
      const p = this.nodes.get(k)!;
      if (Math.hypot(p.x - x, p.z - z) < r) return true;
    }
    return false;
  }

  /** Altura do piso: a do chão ou a do tabuleiro de uma ponte. */
  heightAt(x: number, z: number): number {
    const h = this.ground(x, z);
    for (const b of this.bridges) {
      const dx = b.bx - b.ax, dz = b.bz - b.az, L2 = dx * dx + dz * dz;
      const u = ((x - b.ax) * dx + (z - b.az) * dz) / L2;
      if (u < 0 || u > 1) continue;
      if (Math.abs((x - b.ax) * dz - (z - b.az) * dx) / Math.sqrt(L2) > b.hw) continue;
      return Math.max(h, b.ya + (b.yb - b.ya) * u + b.hump * Math.sin(Math.PI * u));
    }
    return h;
  }

  /** O chão mudou (obras de um edifício): assenta outra vez as estradas dentro deste círculo. */
  redrape(x: number, z: number, r: number) {
    for (const m of this.laid) {
      if (m.isDisposed()) { this.laid.delete(m); continue; }
      const s = m.getBoundingInfo().boundingSphere;
      if (Math.hypot(s.centerWorld.x - x, s.centerWorld.z - z) > s.radiusWorld + r) continue;
      const pos = m.getVerticesData('position')!;
      let moved = false;
      for (let i = 0; i < pos.length; i += 3) {
        if (Math.hypot(pos[i] - x, pos[i + 2] - z) > r) continue;
        const y = this.heightAt(pos[i], pos[i + 2]) + LIFT;
        if (Math.abs(y - pos[i + 1]) > 0.01) { pos[i + 1] = y; moved = true; }
      }
      if (moved) m.updateVerticesData('position', pos);
    }
  }

  route(id: number) { return this.branches.get(id)?.route; }

  /** Liga a porta de um edifício à rede. As ruas que passavam por cima do chão que ele ocupa são refeitas à volta. */
  connect(id: number, door: Door, plots: Plot[]) {
    this.disconnect(id);
    const onTop = [...this.branches.values()].filter(b => b.id > 0 && b.route.pts.some(p => {
      const k = keyOf(p.x, p.z);
      return !this.trunkCells.has(k) && plots.some(o => inPlot(o, p.x, p.z, 2));
    }));
    for (const b of onTop) this.disconnect(b.id);
    this.build(id, door, plots);
    for (const b of onTop) this.build(b.id, b.door, b.plots);
  }

  disconnect(id: number) {
    const b = this.branches.get(id);
    if (!b) return;
    this.version++;
    this.branches.delete(id);
    b.door.drawn = false;
    for (const m of b.meshes) m.dispose();
    // As quadrículas que outro caminho também usa ficam; as outras voltam a ser campo.
    const used = new Set([...this.branches.values()].flatMap(o => o.cells));
    for (const k of b.cells) if (!used.has(k) && !this.trunkCells.has(k)) this.nodes.delete(k);
    // Os troços partilhados que este caminho tinha desenhado passam para os que ficam.
    for (const k of b.cells) if (this.drawn.get(k) === id) this.drawn.delete(k);
    for (const o of this.branches.values()) this.draw(o);
  }

  /** Desenha os troços deste caminho que ainda ninguém desenhou, com um pouco de sobreposição nos entroncamentos. */
  private draw(b: Branch) {
    const n = b.pts.length, last = n - 1;
    const missing = (i: number) => i < last && !this.trunkCells.has(b.cells[i]) && !this.drawn.has(b.cells[i]);
    const need = b.pts.map((_, i) => (i === last ? !b.door.drawn : i > 0 && missing(i)));
    b.door.drawn = true;
    for (let i = 0; i < n; i++) {
      if (!need[i]) continue;
      let j = i;
      while (j + 1 < n && need[j + 1]) j++;
      for (let k = i; k <= j && k < last; k++) this.drawn.set(b.cells[k], b.id);
      const run = b.pts.slice(Math.max(0, i - 1), Math.min(n, j + 2));
      if (run.length > 1) b.meshes.push(...this.lay(catmull(run, 2.5), BRANCH_W, `estrada_${b.id}`, j === last && b.id > 0));
      i = j;
    }
  }

  private build(id: number, door: Door, plots: Plot[]) {
    this.version++;
    const h = this.hub, C = this.home.castle;
    const hall: Plot = { x: this.home.hall.x, z: this.home.hall.z, rot: this.home.hall.rot, hx: 10, hz: HALL_FRONT - 1 };
    const keep: Plot = { x: C.x, z: C.z, rot: -Math.atan2(C.az, C.ax), hx: C.hx + 4, hz: C.hz + 4 };
    const solid = [...plots, hall, keep, ...[...this.branches.values()].flatMap(b => b.plots)];
    const cost = (free: boolean) => (px: number, pz: number) => {
      const k = keyOf(px, pz);
      if (this.nodes.has(k)) return 0.3;
      if (this.walled.has(k)) return Infinity;
      for (const o of solid) if (inPlot(o, px, pz, free ? 0 : 3.5)) return Infinity;
      return this.terrain.water && this.terrain.water.distToWater(px, pz) < 3 ? 15 : 1;
    };
    const from = [{ x: h.x + h.nx * 6, z: h.z + h.nz * 6, g: 0 }], goal = { x: door.x + door.nx * 6, z: door.z + door.nz * 6 };
    const found = this.search(from, goal, CELL, 260, cost(false), 0.3, CELL * 0.9) ?? this.search(from, goal, CELL, 900, cost(true), 0.3, CELL * 1.5);
    if (!found) return;
    // Posições: as das quadrículas que já são estrada ficam; as novas alisam-se entre elas.
    const cells = found.path.map(p => keyOf(p.x, p.z));
    const fixed = cells.map(k => this.nodes.has(k));
    const pts = found.path.map((p, i) => {
      const n = this.nodes.get(cells[i]);
      if (n) return { ...n };
      const jx = (hash2(Math.round(p.x), Math.round(p.z), 401) - 0.5) * 3, jz = (hash2(Math.round(p.x), Math.round(p.z), 402) - 0.5) * 3;
      return { x: p.x + jx, z: p.z + jz };
    });
    if (!fixed[0]) { pts[0] = { x: from[0].x, z: from[0].z }; fixed[0] = true; }
    // Entra a direito na porta de casa.
    const end = pts.length - 1;
    if (!fixed[end]) { pts[end] = { ...goal }; fixed[end] = true; }
    cells.push(keyOf(door.x + door.nx * 1.5, door.z + door.nz * 1.5));
    pts.push({ x: door.x, z: door.z });
    fixed.push(true);
    relax(pts, fixed, 5);
    for (let i = 0; i <= end; i++) if (!this.nodes.has(cells[i])) this.nodes.set(cells[i], pts[i]);
    const route = new Route(catmull([{ x: h.x, z: h.z }, ...pts], 3));
    const branch: Branch = { id, door, plots, cells: cells.slice(0, end + 1), pts, meshes: [], route };
    this.branches.set(id, branch);
    this.draw(branch);
  }

  /** Estrada real entre dois pontos: traçado largo pelo relevo, afinado perto das portas para não bater nas casas. */
  private trunk(a: P, b: P, ga?: Gate, gb?: Gate) {
    const A = ga ? { x: ga.x + ga.ox * 7, z: ga.z + ga.oz * 7 } : a, B = gb ? { x: gb.x + gb.ox * 7, z: gb.z + gb.oz * 7 } : b;
    const water = this.terrain.water;
    const houses = this.towns.flatMap(t => t.outer);
    const wallM = (x: number, z: number, m: number) => this.towns.some(t => Math.hypot(x - t.center.x, z - t.center.z) < t.radius + 60 && insidePoly(t.wall, x, z, m));
    const far = this.search([{ ...A, g: 0 }], B, COARSE, 1500, (x, z) => {
      if (Math.hypot(x - A.x, z - A.z) > 40 && Math.hypot(x - B.x, z - B.z) > 40 && wallM(x, z, 24)) return Infinity;
      return 1 + (water && water.distToWater(x, z) < 12 ? 7 : 0) + (this.nodes.has(keyOf(x, z)) ? -0.5 : 0);
    }, 0.5, COARSE);
    if (!far) return;
    const fineCost = (x: number, z: number) => {
      if (wallM(x, z, 5)) return Infinity;
      for (const o of houses) if ((o.x - x) ** 2 + (o.z - z) ** 2 < 100) return Infinity;
      return this.nodes.has(keyOf(x, z)) ? 0.6 : 1 + (water && water.distToWater(x, z) < 4 ? 12 : 0);
    };
    let pts: P[] = far.path;
    if (gb) {
      const i = pts.findIndex(p => Math.hypot(p.x - B.x, p.z - B.z) < 520);
      const f = i > 1 && this.search([{ ...pts[i], g: 0 }], B, CELL, 200, fineCost, 0.6, CELL);
      if (f) pts = [...pts.slice(0, i), ...f.path, B];
    }
    if (ga) {
      const i = pts.findIndex(p => Math.hypot(p.x - A.x, p.z - A.z) > 420);
      const f = i > 1 && this.search([{ ...A, g: 0 }], pts[i], CELL, 200, fineCost, 0.6, CELL);
      if (f) pts = [A, ...f.path, ...pts.slice(i + 1)];
    }
    // A estrada entra pela porta dentro.
    if (ga) pts = [{ x: ga.x - ga.ox * 3, z: ga.z - ga.oz * 3 }, { x: ga.x + ga.ox * 3, z: ga.z + ga.oz * 3 }, ...pts];
    if (gb) pts = [...pts, { x: gb.x + gb.ox * 3, z: gb.z + gb.oz * 3 }, { x: gb.x - gb.ox * 3, z: gb.z - gb.oz * 3 }];
    relax(pts, pts.map((_, i) => i < 2 || i > pts.length - 3), 4);
    const line = catmull(pts, 4);
    this.trunks.push(line);
    for (const p of line) {
      const k = keyOf(p.x, p.z);
      if (!this.nodes.has(k)) this.nodes.set(k, p);
      this.trunkCells.add(k);
    }
    this.lay(line, TRUNK_W, `estrada_real_${this.trunks.length}`, false);
    this.edgeStones(line);
  }

  /** A* numa quadrícula: o custo cresce com o declive no sentido da marcha; `mult` pesa cada ponto. */
  private search(starts: (P & { g: number })[], goal: P, cell: number, margin: number, mult: (x: number, z: number) => number, minMult: number, reach: number): { path: P[]; start: number } | null {
    const xs = [goal.x, ...starts.map(s => s.x)], zs = [goal.z, ...starts.map(s => s.z)];
    const T = this.terrain;
    const i0 = Math.floor(Math.max(T.xMin + 20, Math.min(...xs) - margin) / cell), i1 = Math.floor(Math.min(T.xMax - 20, Math.max(...xs) + margin) / cell);
    const j0 = Math.floor(Math.max(T.zMin + 20, Math.min(...zs) - margin) / cell), j1 = Math.floor(Math.min(T.zMax - 20, Math.max(...zs) + margin) / cell);
    const nx = i1 - i0 + 1, nz = j1 - j0 + 1, N = nx * nz;
    const G = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const H = new Float32Array(N).fill(NaN), M = new Float32Array(N).fill(NaN);
    const px = (k: number) => (i0 + (k % nx) + 0.5) * cell, pz = (k: number) => (j0 + Math.floor(k / nx) + 0.5) * cell;
    const heap: number[] = [], F: number[] = [];
    const push = (k: number, f: number) => {
      let i = heap.length; heap.push(k); F.push(f);
      while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= F[i]) break; swap(p, i); i = p; }
    };
    const swap = (a: number, b: number) => { const k = heap[a], f = F[a]; heap[a] = heap[b]; F[a] = F[b]; heap[b] = k; F[b] = f; };
    const pop = () => {
      const k = heap[0], n = heap.length - 1; swap(0, n); heap.pop(); F.pop();
      let i = 0;
      for (;;) { let s = i; const l = 2 * i + 1, r = l + 1; if (l < n && F[l] < F[s]) s = l; if (r < n && F[r] < F[s]) s = r; if (s === i) break; swap(s, i); i = s; }
      return k;
    };
    const est = (k: number) => Math.hypot(px(k) - goal.x, pz(k) - goal.z) * minMult;
    const root = new Map<number, number>();
    starts.forEach((s, n) => {
      const k = (Math.floor(s.z / cell) - j0) * nx + Math.floor(s.x / cell) - i0;
      if (s.g < G[k]) { G[k] = s.g; root.set(k, n); push(k, s.g + est(k)); }
    });
    while (heap.length) {
      const k = pop();
      if (done[k]) continue;
      done[k] = 1;
      const x = px(k), z = pz(k);
      if (Math.hypot(x - goal.x, z - goal.z) <= reach) {
        const path: P[] = [];
        let c = k;
        for (; from[c] >= 0; c = from[c]) path.push({ x: px(c), z: pz(c) });
        path.push({ x: px(c), z: pz(c) });
        return { path: path.reverse(), start: root.get(c) ?? 0 };
      }
      if (Number.isNaN(H[k])) H[k] = T.heightAt(x, z);
      const ci = k % nx, cj = Math.floor(k / nx);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const q = nj * nx + ni;
        if (done[q]) continue;
        if (Number.isNaN(H[q])) { H[q] = T.heightAt(px(q), pz(q)); M[q] = mult(px(q), pz(q)); }
        else if (Number.isNaN(M[q])) M[q] = mult(px(q), pz(q));
        if (M[q] === Infinity) continue;
        const d = Math.hypot(di, dj) * cell, grade = Math.abs(H[q] - H[k]) / d;
        const g = G[k] + d * M[q] * (1 + (grade / 0.13) ** 2);
        if (g < G[q]) { G[q] = g; from[q] = k; push(q, g + est(q)); }
      }
    }
    return null;
  }

  /** Desenha uma estrada: fita com trilhos das carroças, erva ao meio e bermas esbatidas; pontes sobre a água. */
  private lay(line: P[], width: number, name: string, fadeEnd: boolean): Mesh[] {
    const out: Mesh[] = [];
    const n = line.length;
    if (n < 2) return out;
    // Calçada perto da Câmara, terra batida no resto: parte a linha onde muda.
    const paved = (p: P) => Math.hypot(p.x - this.hub.x, p.z - this.hub.z) < PAVED;
    const cut = line.findIndex((p, i) => i > 0 && paved(p) !== paved(line[0]));
    if (cut > 1 && cut < n - 1) return [...this.lay(line.slice(0, cut + 1), width, name, false), ...this.lay(line.slice(cut), width, name, fadeEnd)];
    const street = paved(line[n >> 1]) || paved(line[0]);
    const water = this.terrain.water;
    // Troços sobre a água, com um pouco de margem para cada lado.
    const wet = line.map(p => !!water && water.distToWater(p.x, p.z) < 1.5);
    for (let i = 0; i < n; i++) if (wet[i]) {
      let j = i;
      while (j + 1 < n && wet[j + 1]) j++;
      const a = line[Math.max(0, i - 3)], b = line[Math.min(n - 1, j + 3)];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L > 6 && L < 90) out.push(this.bridge(a, b, width));
      i = j;
    }
    // Perfil da rua: [posição na largura, opacidade, cor]. Na calçada, um lancil escuro de cada lado e o meio mais gasto.
    const cross: [number, number, [number, number, number]][] = street ? [
      [-1.08, 0, [0.8, 0.8, 0.72]], [-0.98, 1, [0.72, 0.7, 0.66]], [-0.84, 1, [1.0, 0.98, 0.95]], [0, 1, [1.12, 1.1, 1.06]],
      [0.84, 1, [1.0, 0.98, 0.95]], [0.98, 1, [0.72, 0.7, 0.66]], [1.08, 0, [0.8, 0.8, 0.72]]
    ] : [
      [-1, 0, [0.95, 0.95, 0.85]], [-0.72, 1, [0.94, 0.93, 0.88]], [-0.4, 1, [1.1, 1.08, 1.04]], [0, 1, [0.92, 0.95, 0.8]],
      [0.4, 1, [1.1, 1.08, 1.04]], [0.72, 1, [0.94, 0.93, 0.88]], [1, 0, [0.95, 0.95, 0.85]]
    ];
    const W = cross.length;
    for (let s = 0; s < n - 1; s += 100) {
      const e = Math.min(n - 1, s + 100);
      const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
      for (let i = s; i <= e; i++) {
        const p = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
        let dx = b.x - a.x, dz = b.z - a.z;
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const fade = fadeEnd ? Math.min(1, (n - 1 - i) / 2 + 0.35) : 1;
        cross.forEach(([f, al, c], k) => {
          const jag = k === 0 || k === W - 1 ? 0.8 + hash2(Math.round(p.x), Math.round(p.z), 410 + k) * 0.5 : 1;
          const x = p.x - dz * f * jag * width * 0.5, z = p.z + dx * f * jag * width * 0.5;
          pos.push(x, this.heightAt(x, z) + LIFT, z);
          uv.push(x / (street ? 4.5 : 6), z / (street ? 4.5 : 6));
          const v = 0.95 + 0.1 * hash2(Math.round(p.x / 9), Math.round(p.z / 9), 5);
          // Terra clara, cor de areia, ou granito quente: o tom vai nos vértices (a luz do material satura em 1).
          const [tr, tg, tb] = street ? [1.4, 1.27, 1.08] : [1.42, 1.72, 1.75];
          col.push(c[0] * v * tr, c[1] * v * tg, c[2] * v * tb, al * fade);
        });
        for (let f = -1; f <= 1; f += 0.5) {
          const x = p.x - dz * f * (width / 2 + 1.4), z = p.z + dx * f * (width / 2 + 1.4);
          this.marks.add(`${Math.floor(x / 2)},${Math.floor(z / 2)}`);
        }
        if (i % 3 === 0) this.onPath?.(p.x, p.z, width / 2 + 2.4);
        if (i < e) for (let k = 0; k < W - 1; k++) {
          const q = (i - s) * W + k;
          idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1);
        }
      }
      const vd = new VertexData();
      const nor: number[] = [];
      VertexData.ComputeNormals(pos, idx, nor);
      if (nor[1 + 3 * (W >> 1)] < 0) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
      vd.positions = pos; vd.uvs = uv; vd.colors = col; vd.indices = idx; vd.normals = nor;
      const m = new Mesh(name, this.scene);
      vd.applyToMesh(m, true);
      this.laid.add(m);
      m.hasVertexAlpha = true;
      m.material = street ? this.paveMat : this.mat;
      m.isPickable = false;
      m.freezeWorldMatrix();
      this.look.addReceiver(m);
      out.push(m);
    }
    return out;
  }

  /** Largo calcetado à porta da Câmara, onde todas as ruas se juntam. */
  private square(c: P, r: number) {
    const N = 36, rings: [number, number, number][] = [[0, 1, 1.12], [0.35, 1, 1.1], [0.7, 1, 1.02], [0.9, 1, 0.96], [0.97, 1, 0.72], [1.06, 0, 0.8]];
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    rings.forEach(([f, al, k], j) => {
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2, q = r * f * (1 + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7));
        const x = c.x + Math.cos(a) * q, z = c.z + Math.sin(a) * q;
        pos.push(x, this.heightAt(x, z) + LIFT, z); uv.push(x / 4.5, z / 4.5); col.push(1.4 * k, 1.27 * k, 1.08 * k, al);
        if (j) { const n = j * N + i, m = j * N + ((i + 1) % N); idx.push(n - N, m - N, n, n, m - N, m); }
      }
    });
    for (let x = -r - 2; x <= r + 2; x += 1.5) for (let z = -r - 2; z <= r + 2; z += 1.5) if (x * x + z * z < (r + 1.4) ** 2) this.marks.add(`${Math.floor((c.x + x) / 2)},${Math.floor((c.z + z) / 2)}`);
    const vd = new VertexData();
    vd.positions = pos; vd.uvs = uv; vd.colors = col; vd.indices = idx; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0));
    const m = new Mesh('largo', this.scene);
    vd.applyToMesh(m, true);
    this.laid.add(m);
    m.hasVertexAlpha = true; m.material = this.paveMat; m.isPickable = false;
    m.freezeWorldMatrix();
    this.look.addReceiver(m);
  }

  /** Ponte de pedra em arcos, com o tabuleiro em lomba e guardas, como a da Portagem. */
  private bridge(a: P, b: P, width: number): Mesh {
    const T = this.terrain;
    const L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    const br: Bridge = { ax: a.x, az: a.z, bx: b.x, bz: b.z, hw: width / 2 + 0.5, ya: T.heightAt(a.x, a.z), yb: T.heightAt(b.x, b.z), hump: 1.2 + L * 0.055 };
    this.bridges.push(br);
    const deck = (u: number) => br.ya + (br.yb - br.ya) * u + br.hump * Math.sin(Math.PI * u);
    const arches = Math.max(1, Math.round(L / 13)), N = arches * 14;
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    const strip = (rows: [number, number, number][][], shade: number[]) => {
      const n0 = pos.length / 3, w = rows[0].length;
      rows.forEach((r, i) => r.forEach(([d, y, s], k) => {
        const x = a.x + ux * d - uz * s, z = a.z + uz * d + ux * s;
        pos.push(x, y, z); uv.push(d / 3, (y + s) / 3); col.push(shade[k], shade[k], shade[k] * 0.98, 1);
        if (i && k) { const q = n0 + i * w + k; idx.push(q - w - 1, q - 1, q - w, q - w, q - 1, q); }
      }));
    };
    const under = (d: number) => {
      const f = ((d / L) * arches) % 1, r = Math.min(1, Math.abs(f - 0.5) * 2 / 0.82);
      const base = T.heightAt(a.x + ux * d, a.z + uz * d) - 1.5;
      return r >= 1 ? base : Math.max(base, deck(d / L) - 0.7 - (1 - Math.sqrt(1 - r * r)) * 4.2);
    };
    const hw = br.hw;
    const S = Array.from({ length: N + 1 }, (_, i) => (i / N) * L);
    for (const s of [-1, 1]) {
      strip(S.map(d => [[d, under(d), s * hw], [d, deck(d / L), s * hw], [d, deck(d / L) + 0.95, s * hw]]), [0.62, 0.95, 1.08]);
      strip(S.map(d => [[d, deck(d / L) + 0.95, s * hw], [d, deck(d / L) + 0.95, s * (hw - 0.45)], [d, deck(d / L) - 0.1, s * (hw - 0.45)]]), [1.15, 1.15, 0.85]);
    }
    strip(S.map(d => [[d, under(d), -hw], [d, under(d), hw]]), [0.5, 0.5]);
    const vd = new VertexData(), nor: number[] = [];
    VertexData.ComputeNormals(pos, idx, nor);
    vd.positions = pos; vd.uvs = uv; vd.colors = col; vd.indices = idx; vd.normals = nor;
    const m = new Mesh('ponte', this.scene);
    vd.applyToMesh(m);
    this.stoneMat.twoSidedLighting = true;
    m.material = this.stoneMat;
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.look.addCaster(m); this.look.addReceiver(m);
    return m;
  }

  /** Pedras soltas nas bermas das estradas reais. */
  private edgeStones(line: P[]) {
    const mats: number[] = [];
    const m = new Matrix(), q = new Quaternion();
    for (let i = 2; i < line.length - 2; i++) for (const s of [-1, 1]) {
      const p = line[i], h = hash2(Math.round(p.x * 2), Math.round(p.z * 2), 420 + s);
      if (h > 0.3) continue;
      const a = line[i - 1], b = line[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const off = s * (TRUNK_W / 2 + 0.2 + h * 2), x = p.x - ((b.z - a.z) / l) * off, z = p.z + ((b.x - a.x) / l) * off;
      if (this.terrain.water && this.terrain.water.distToWater(x, z) < 2) continue;
      const k = 0.35 + (h / 0.3) * 0.55;
      Quaternion.RotationYawPitchRollToRef(h * 90, 0.2, 0.1, q);
      Matrix.ComposeToRef(new Vector3(k * 1.3, k * 0.8, k), q, new Vector3(x, this.terrain.heightAt(x, z) + k * 0.2, z), m);
      for (const v of m.asArray()) mats.push(v);
    }
    if (!mats.length) return;
    const st = pebble(this.scene);
    st.material = this.stoneMat;
    st.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true);
    st.thinInstanceRefreshBoundingInfo(false);
    st.isPickable = false;
    this.look.addReceiver(st);
  }
}

/** Pedra arredondada com poucas faces (12 triângulos por meia esfera achatada). */
function pebble(scene: Scene): Mesh {
  const pos: number[] = [0, 0.75, 0], idx: number[] = [], uv: number[] = [0.5, 0.5], col: number[] = [1.2, 1.18, 1.1, 1];
  const R = 6;
  for (const [y, r, c] of [[0.45, 0.8, 1.1], [-0.3, 1, 0.65]] as const) for (let k = 0; k < R; k++) {
    const a = (k / R) * Math.PI * 2, j = 0.85 + hash2(k, y > 0 ? 1 : 2, 9) * 0.3;
    pos.push(Math.cos(a) * r * j, y, Math.sin(a) * r * j); uv.push(0.5 + Math.cos(a) * 0.4, 0.5 + Math.sin(a) * 0.4); col.push(c, c, c * 0.95, 1);
  }
  for (let k = 0; k < R; k++) {
    const a = 1 + k, b = 1 + ((k + 1) % R), c = a + R, d = b + R;
    idx.push(0, a, b, a, c, b, b, c, d);
  }
  const vd = new VertexData(), nor: number[] = [];
  VertexData.ComputeNormals(pos, idx, nor);
  if (nor[1] < 0) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  vd.positions = pos; vd.uvs = uv; vd.colors = col; vd.indices = idx; vd.normals = nor;
  const m = new Mesh('berma', scene);
  vd.applyToMesh(m);
  return m;
}

/** Alisa uma linha de pontos deixando quietos os fixos. */
function relax(pts: P[], fixed: boolean[], times: number) {
  for (let t = 0; t < times; t++) {
    const old = pts.map(p => ({ x: p.x, z: p.z }));
    for (let i = 1; i < pts.length - 1; i++) if (!fixed[i]) {
      pts[i].x = (old[i - 1].x + 2 * old[i].x + old[i + 1].x) / 4;
      pts[i].z = (old[i - 1].z + 2 * old[i].z + old[i + 1].z) / 4;
    }
  }
}

/** Curva suave (Catmull-Rom) pelos pontos, com um ponto a cada `step` metros. */
export function catmull(pts: P[], step: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
