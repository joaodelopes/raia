import { Color3, Matrix, Mesh, Quaternion, Scene, StandardMaterial, Vector3, VertexData } from '@babylonjs/core';
import type { Terrain } from './terrain';
import type { Settlement, Gate } from './settlement';
import type { Look } from './look';
import { zone } from './poly';
import { castleDistance, wallDistance } from './settlement';
import { CELL as GRID, Grid, PLAZA, cellOf, findPath, keyOf, lotCells, type Cell } from './sim/grid';
import { HALF, RoadEdgePlugin, RoadTiles } from './roadtiles';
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

/** Quadrícula (m) das estradas reais que atravessam o mapa, longe da vila. */
const CELL = 8, COARSE = 24;
const TRUNK_W = 5.4;
/** Raio (m) à volta da Câmara onde as ruas são calcetadas. */
const PAVED = 130;
/** Até esta distância (m) da Câmara as estradas reais seguem a grelha da vila; mais longe seguem o relevo. */
const GRID_REACH = 640;
/** Altura (m) da estrada acima do chão. */
const LIFT = 0.24;
/** Do centro da Casa da Câmara ao fim dos degraus da porta (m). */
const HALL_FRONT = 7;

const spot = (x: number, z: number, side: number) => (Math.floor(x / side) + 16384) * 32768 + Math.floor(z / side) + 16384;
const near2 = (x: number, z: number) => spot(x, z, 2);
const nodeOf = (x: number, z: number) => spot(x, z, CELL);

/** Porta de um edifício: ponto no chão e direção para fora. */
export interface Door { x: number; z: number; nx: number; nz: number }
/** Ligação da porta de um edifício ao meio da rua em frente. */
interface Access { door: Door; street: P; mesh?: Mesh; key: string; route?: Route }
interface Bridge { ax: number; az: number; bx: number; bz: number; hw: number; ya: number; yb: number; hump: number }
/** O que a rede precisa de saber do jogo. */
export interface StreetPlan { version: number; streets: Set<number>; way(id: number): number[] }

/**
 * Ruas e estradas. Na vila tudo segue a grelha, alinhada com a Câmara e o castelo: ruas a direito,
 * esquinas em ângulo reto, calçada ao pé da Câmara e terra batida mais longe. As estradas reais saem
 * pelas portas, seguem a grelha até sair do território e continuam pelo relevo até Castelo de Vide e Castela.
 */
export class Roads {
  /** Estradas reais (linhas de pontos), para a gente e as sebes. */
  readonly trunks: P[][] = [];
  readonly grid: Grid;
  /** Quadrados de rua que já lá estão no começo do jogo. */
  readonly streets: number[];
  private marks = new Set<number>();
  private nodes = new Set<number>();
  private bridges: Bridge[] = [];
  private laid = new Set<Mesh>();
  private tiles: RoadTiles;
  private doors = new Map<number, Access>();
  private seen = -1;
  private mat: StandardMaterial;
  private stoneMat: StandardMaterial;
  private pavedMat: StandardMaterial;
  private home: Settlement;
  private hub: P;
  /** Muda sempre que a rede muda (a gente que passeia segue as ruas novas). */
  get version() { return this.seen; }
  /** Chão com terreiros dos edifícios (posto pela vista do jogo). */
  ground: (x: number, z: number) => number;
  /** Por onde passa uma estrada nova (cortar árvores e muros). */
  onPath?: (x: number, z: number, r: number) => void;

  /** Da Câmara à estrada de Castelo de Vide, até onde ela sai do território. */
  vide!: Route;

  constructor(private scene: Scene, private terrain: Terrain, private look: Look, private towns: Settlement[], castile?: P) {
    this.home = towns[0];
    this.ground = (x, z) => terrain.heightAt(x, z);
    const m = new StandardMaterial('estrada', scene);
    m.diffuseTexture = tex('terra', scene);
    m.diffuseColor = new Color3(1.15, 1.1, 1.0);
    m.specularColor = Color3.Black();
    m.zOffset = -2;
    m.backFaceCulling = false;
    new RoadEdgePlugin(m, 0.5, 1);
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
    new RoadEdgePlugin(c, 0.42, 1);
    this.pavedMat = c;

    const [mar, ...rest] = towns, h = mar.hall, G = this.grid = new Grid(h);
    this.hub = { x: h.x - Math.sin(h.rot) * HALL_FRONT, z: h.z - Math.cos(h.rot) * HALL_FRONT };
    this.tiles = new RoadTiles(scene, G, { paved: c, dirt: m }, (x, z) => this.heightAt(x, z) + LIFT,
      (i, j) => { const p = G.center(i, j); return Math.hypot(p.x - this.hub.x, p.z - this.hub.z) < PAVED; }, q => look.addReceiver(q, true));

    // Ruas de sempre: o largo da Câmara, uma rua a direito para cada porta e as estradas reais.
    const net = new Set(PLAZA), hall = new Set(lotCells(G.lot('camara', 0, 0, 0)));
    const height = (i: number, j: number) => { const p = G.center(i, j); return terrain.heightAt(p.x, p.z); };
    const cost = (i: number, j: number) => {
      const k = keyOf(i, j), { x, z } = G.center(i, j);
      if (net.has(k)) return 0.35;
      if (hall.has(k) || castleDistance(mar, x, z) < 9 || wallDistance(mar, x, z) < 7) return Infinity;
      return terrain.water && terrain.water.distToWater(x, z) < 6 ? 12 : 1;
    };
    const ends = new Map<Gate, Cell>(), inner = new Map<Gate, Cell[]>();
    for (const g of mar.gates) {
      const [gi, gj] = G.cellAt(g.x, g.z), [ox, oz] = G.local(G.x0 + g.ox, G.z0 + g.oz);
      const [di, dj]: Cell = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0] : [0, Math.sign(oz)];
      const inside: Cell = [gi - di * 2, gj - dj * 2], path = findPath([0, -3], inside, { cost, height, turn: 9, margin: 14, min: 0.35 });
      for (const q of path ?? []) net.add(keyOf(...q));
      inner.set(g, [...(path ?? []), ...[-1, 0, 1, 2].map((k): Cell => [gi + di * k, gj + dj * k])]);
      for (let k = -2; k <= 3; k++) net.add(keyOf(gi + di * k, gj + dj * k));
      ends.set(g, [gi + di * 3, gj + dj * 3]);
    }
    /** Estrada real pela grelha, da porta até ao sítio onde sai do território. */
    const leave = (g: Gate, to: Gate | P) => {
      const start = ends.get(g)!, from = G.center(...start), far = this.wide(from, 'ox' in to ? { x: to.x + to.ox * 7, z: to.z + to.oz * 7 } : to) ?? [];
      const out = far.findIndex(p => Math.hypot(p.x - h.x, p.z - h.z) > GRID_REACH);
      const path = out > 0 ? findPath(start, G.cellAt(far[out].x, far[out].z), { cost, height, turn: 5, margin: 40, stride: 3, min: 0.35 }) : null;
      const seen = [...inner.get(g)!, ...(path ?? [start])].map(q => G.center(...q));
      this.vide ??= new Route([this.hub, ...seen.filter((p, i) => !i || Math.hypot(p.x - seen[i - 1].x, p.z - seen[i - 1].z) > 0.1)]);
      if (!path) { this.trunk(from, to, []); return; }
      for (const q of path) net.add(keyOf(...q));
      const line = path.filter((_, i) => i % 2 === 0 || i === path.length - 1).map(q => G.center(...q));
      this.trunk(line[line.length - 1], to, line);
    };
    const gA = this.gateToward(mar, rest[0]?.center ?? mar.center);
    const east = castile ?? { x: terrain.xMax - 40, z: mar.summit.z - 400 }; // para onde fica Castela
    const gE = this.gateToward({ ...mar, gates: mar.gates.length > 1 ? mar.gates.filter(g => g !== gA) : mar.gates }, east);
    if (rest[0]) {
      const gB = this.gateToward(rest[0], mar.center);
      leave(gA, gB);
      const gW = rest[0].gates.find(g => g !== gB) ?? gB;
      this.trunk(gW, { x: rest[0].center.x < 0 ? terrain.xMin + 40 : terrain.xMax - 40, z: rest[0].center.z + 250 }, []);
    }
    leave(gE, east);
    this.streets = [...net];
    this.tiles.set(net);
    this.tiles.flush();
  }

  /** Ruas da vila de outro jogador, na grelha dela. */
  rivalTiles(grid: Grid, hall: P): RoadTiles {
    return new RoadTiles(this.scene, grid, { paved: this.pavedMat, dirt: this.mat }, (x, z) => this.heightAt(x, z) + LIFT,
      (i, j) => { const p = grid.center(i, j); return Math.hypot(p.x - hall.x, p.z - hall.z) < PAVED; }, m => this.look.addReceiver(m, true));
  }

  private gateToward(t: Settlement, p: P): Gate {
    const dist = (g: Gate) => Math.hypot(g.x + g.ox * 60 - p.x, g.z + g.oz * 60 - p.z);
    return [...t.gates].sort((a, b) => dist(a) - dist(b))[0];
  }

  /** Há rua ou estrada (com uma pequena folga) neste ponto? */
  near(x: number, z: number) { return this.tiles.has(keyOf(...this.grid.cellAt(x, z))) || this.marks.has(near2(x, z)); }

  /** Há uma estrada real, das que não seguem a grelha, a menos de r metros? */
  trail(x: number, z: number, r: number) {
    for (let a = -r; a <= r; a += 2) for (let b = -r; b <= r; b += 2) if (a * a + b * b <= r * r && this.marks.has(near2(x + a, z + b))) return true;
    return false;
  }

  /** Ruas da vila do jogador (da Câmara a cada edifício), para a gente passear. */
  lines(): P[][] { return [...this.doors.values()].flatMap(a => (a.route ? [a.route.pts] : [])); }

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
    this.tiles.touch(x, z, r);
    this.tiles.flush();
    for (const m of this.laid) {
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

  route(id: number) { return this.doors.get(id)?.route; }

  /** Liga a porta de um edifício ao quadrado de rua que tem em frente. */
  connect(id: number, door: Door, cell: Cell) {
    this.disconnect(id);
    // Da porta a direito até ao eixo da rua.
    const c = this.grid.center(...cell), d = (c.x - door.x) * door.nx + (c.z - door.z) * door.nz;
    this.doors.set(id, { door, street: { x: door.x + door.nx * d, z: door.z + door.nz * d }, key: '' });
    this.seen = -1;
  }

  disconnect(id: number) {
    const a = this.doors.get(id);
    if (!a) return;
    a.mesh?.dispose();
    if (a.mesh) this.laid.delete(a.mesh);
    this.doors.delete(id);
  }

  /** Acerta as ruas com o estado do jogo. */
  sync(plan: StreetPlan) {
    if (plan.version === this.seen) return;
    this.seen = plan.version;
    for (const k of this.tiles.set(plan.streets)) { const p = this.grid.center(...cellOf(k)); this.onPath?.(p.x, p.z, GRID * 0.8); }
    this.tiles.flush();
    for (const [id, a] of this.doors) {
      const way = plan.way(id), key = way.join();
      if (key === a.key) continue;
      a.key = key;
      a.route = way.length ? new Route(bends([this.hub, ...way.map(k => this.grid.center(...cellOf(k))), a.street, a.door])) : undefined;
      if (a.mesh || !way.length) continue;
      // Entrada: um carreiro da beira da rua à porta.
      const d = Math.hypot(a.street.x - a.door.x, a.street.z - a.door.z), n = Math.max(2, Math.ceil(d - HALF)), e = Math.max(0.5, d - HALF + 0.35);
      const line = Array.from({ length: n + 1 }, (_, i) => ({ x: a.door.x + (a.door.nx * e * (n - i)) / n, z: a.door.z + (a.door.nz * e * (n - i)) / n }));
      [a.mesh] = this.lay(line, 2.6, `entrada_${id}`, true);
    }
  }

  /** Traçado largo pelo relevo entre dois pontos, por fora das muralhas. */
  private wide(A: P, B: P): P[] | null {
    const water = this.terrain.water;
    const walls = this.towns.map(t => zone(t.wall, 24)), wall = (x: number, z: number) => this.towns.some((t, i) => Math.hypot(x - t.center.x, z - t.center.z) < t.radius + 60 && walls[i](x, z));
    return this.search([{ ...A, g: 0 }], B, COARSE, 1500, (x, z) => {
      if (Math.hypot(x - A.x, z - A.z) > 40 && Math.hypot(x - B.x, z - B.z) > 40 && wall(x, z)) return Infinity;
      return 1 + (water && water.distToWater(x, z) < 12 ? 7 : 0) + (this.nodes.has(nodeOf(x, z)) ? -0.5 : 0);
    }, 0.5, COARSE)?.path ?? null;
  }

  /**
   * Estrada real pelo relevo. `a` é uma porta ou o ponto onde a estrada deixa a grelha (e então `before` é
   * a parte que já vem de trás); `b` é uma porta de outra vila ou a beira do mapa.
   */
  private trunk(a: Gate | P, b: Gate | P, before: P[]) {
    const ga = 'ox' in a ? a : undefined, gb = 'ox' in b ? b : undefined;
    const A = ga ? { x: ga.x + ga.ox * 7, z: ga.z + ga.oz * 7 } : a, B = gb ? { x: gb.x + gb.ox * 7, z: gb.z + gb.oz * 7 } : b;
    const water = this.terrain.water, houses = this.towns.flatMap(t => t.outer);
    let pts = this.wide(A, B);
    if (!pts) return;
    // Perto das portas, um traçado mais fino, para não bater nas casas.
    const walls = this.towns.map(t => zone(t.wall, 5)), fineCost = (x: number, z: number) => {
      if (this.towns.some((t, i) => Math.hypot(x - t.center.x, z - t.center.z) < t.radius + 60 && walls[i](x, z))) return Infinity;
      for (const o of houses) if ((o.x - x) ** 2 + (o.z - z) ** 2 < 100) return Infinity;
      return this.nodes.has(nodeOf(x, z)) ? 0.6 : 1 + (water && water.distToWater(x, z) < 4 ? 12 : 0);
    };
    if (gb) {
      const i = pts.findIndex(p => Math.hypot(p.x - B.x, p.z - B.z) < 520);
      const f = i > 1 && this.search([{ ...pts[i], g: 0 }], B, CELL, 200, fineCost, 0.6, CELL);
      if (f) pts = [...pts.slice(0, i), ...f.path, B];
      pts = [...pts, { x: gb.x + gb.ox * 3, z: gb.z + gb.oz * 3 }, { x: gb.x - gb.ox * 3, z: gb.z - gb.oz * 3 }];
    }
    if (ga) {
      const i = pts.findIndex(p => Math.hypot(p.x - A.x, p.z - A.z) > 420);
      const f = i > 1 && this.search([{ ...A, g: 0 }], pts[i], CELL, 200, fineCost, 0.6, CELL);
      if (f) pts = [A, ...f.path, ...pts.slice(i + 1)];
      pts = [{ x: ga.x - ga.ox * 3, z: ga.z - ga.oz * 3 }, { x: ga.x + ga.ox * 3, z: ga.z + ga.oz * 3 }, ...pts];
    } else pts = [A, ...pts.slice(1)];
    relax(pts, pts.map((_, i) => i < (ga ? 2 : 1) || i > pts!.length - 3), 4);
    const line = catmull(pts, 4);
    this.trunks.push([...before, ...line]);
    for (const p of line) this.nodes.add(nodeOf(p.x, p.z));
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
    // Perfil: [posição na largura, opacidade, cor], com trilhos das carroças e erva ao meio.
    const cross: [number, number, [number, number, number]][] = [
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
          uv.push(x / 6, z / 6);
          const v = 0.95 + 0.1 * hash2(Math.round(p.x / 9), Math.round(p.z / 9), 5);
          // Terra clara, cor de areia: o tom vai nos vértices (a luz do material satura em 1).
          col.push(c[0] * v * 1.42, c[1] * v * 1.72, c[2] * v * 1.75, al * fade);
        });
        for (let f = -1; f <= 1; f += 0.5) {
          const x = p.x - dz * f * (width / 2 + 1.4), z = p.z + dx * f * (width / 2 + 1.4);
          this.marks.add(near2(x, z));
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
      m.material = this.mat;
      m.isPickable = false;
      m.freezeWorldMatrix();
      this.look.addReceiver(m, true);
      out.push(m);
    }
    return out;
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

/** Caminho de quem anda pelas ruas: a direito, com as esquinas um pouco cortadas, e um ponto pelo menos a cada 6 m. */
function bends(pts: P[]): P[] {
  const line = pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.4), out: P[] = [line[0]];
  const to = (q: P) => {
    const p = out[out.length - 1], n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 6);
    for (let k = 1; k <= n; k++) out.push({ x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n });
  };
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i - 1], b = line[i], c = line[i + 1], u = Math.hypot(b.x - a.x, b.z - a.z), v = Math.hypot(c.x - b.x, c.z - b.z);
    const ax = (a.x - b.x) / u, az = (a.z - b.z) / u, cx = (c.x - b.x) / v, cz = (c.z - b.z) / v;
    if (Math.abs(ax * cz - az * cx) < 0.05) continue; // vai a direito
    const r = Math.min(1.6, u / 2, v / 2);
    to({ x: b.x + ax * r, z: b.z + az * r });
    to({ x: b.x + (ax + cx) * r * 0.3, z: b.z + (az + cz) * r * 0.3 });
    to({ x: b.x + cx * r, z: b.z + cz * r });
  }
  to(line[line.length - 1]);
  return out;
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
