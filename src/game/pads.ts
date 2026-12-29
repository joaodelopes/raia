import { Color3, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import { smoothstep } from '../terrain';
import type { Look } from '../look';
import { tex } from '../textures';

/**
 * Obras na encosta: cada edifício (com a sua horta, curral ou seara) assenta num terreiro plano a
 * meia altura da pegada. Do lado de cima corta-se a terra, do lado de baixo enche-se, e um muro baixo
 * de pedra seca com um talude de cada lado liga o terreiro ao relevo, como nos socalcos de Marvão.
 *
 * As quadrículas do terreno (~27 × 20 m) são grandes de mais para isto; onde há obras deixam de se
 * desenhar e são trocadas por uma malha fina com o mesmo material. `apply` é a única descrição da forma:
 * a malha, as estradas, as figuras e a erva perguntam-lhe todas a altura do chão.
 */
export interface Rect { x: number; z: number; rot: number; hx: number; hz: number }
export interface Pad extends Rect {
  /** Raio dos cantos, cota do terreiro, inclinação dos taludes e alcance da obra para lá do terreiro (m). */
  rc: number; top: number; k: number; R: number;
  /** Terreiros do mesmo edifício têm o mesmo grupo: entre eles o chão é liso. */
  group: number;
  main: boolean;
}

/** Rampa (m) à volta do terreiro por onde as figuras sobem e descem. */
const RAMP = 1.6;
/** Altura do muro (m) a segurar o corte (lado de cima) e o aterro (lado de baixo); o resto é talude. */
const CUT = 1.2, FILL = 1.5;
const MAX_REACH = 16;
/** Lado (m) das células do índice de procura. */
const CELL = 32;
/** Os grupos dos edifícios da vila do lugar n (0 a 7) começam em (n + 1) × ZONE. */
export const ZONE = 1e6;
const zoneOf = (p: Pad) => Math.floor(p.group / ZONE);

interface Piece { pos: number[]; nor: number[]; uv: number[]; col: number[]; spl: number[]; idx: number[] }
const piece = (): Piece => ({ pos: [], nor: [], uv: [], col: [], spl: [], idx: [] });

export class Pads {
  private list = new Set<Pad>();
  private index = new Map<string, Pad[]>();
  private wallMat: StandardMaterial;
  /** Uma malha de chão e outra de muros por vila: a minha é a zona 0, as dos rivais ficam longe e só se refazem quando mudam. */
  private zones = new Map<number, { ground?: Mesh; walls?: Mesh; cells: Map<number, Piece> }>();
  /** Geometria já calculada, por terreiro (e por quadrícula, em cada zona), para só refazer o que mudou. */
  private padGeo = new Map<Pad, { floor: Piece; wall: Piece }>();
  private dirty: { x: number; z: number; r: number; zone: number }[] = [];
  /** Há uma estrada aqui? (o muro abre e o talude faz rampa) */
  onRoad?: (x: number, z: number) => boolean;
  /** Distância (m) à construção fixa mais próxima (muralhas, casas da vila), onde a terra não se mexe. */
  clearance?: (x: number, z: number) => number;
  /** O chão mudou neste círculo (assentar outra vez as estradas). */
  onChange?: (x: number, z: number, r: number) => void;

  constructor(private scene: Scene, private terrain: Terrain, private look: Look) {
    const m = new StandardMaterial('socalco', scene);
    m.diffuseTexture = tex('pedra', scene);
    m.diffuseColor = new Color3(1.32, 1.18, 1.0); // granito quente, como os muros ao sol
    m.specularColor = Color3.Black();
    this.wallMat = m;
    terrain.works = this;
  }

  // ---------- A forma do chão ----------

  /** Cota do terreiro comum a um conjunto de retângulos: a média do relevo, um pouco puxada para cima. */
  topFor(rects: Rect[]): number {
    let sum = 0, n = 0, max = -Infinity;
    for (const p of rects) {
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const lx = -p.hx + (2 * p.hx * i) / 6, lz = -p.hz + (2 * p.hz * j) / 6;
        const h = this.terrain.baseAt(p.x + lx * c + lz * s, p.z - lx * s + lz * c);
        sum += h; n++; max = Math.max(max, h);
      }
    }
    const mean = sum / n;
    return mean + (max - mean) * 0.15 + 0.06;
  }

  add(r: Rect, top: number, group: number, main: boolean): Pad {
    const pad: Pad = { ...r, rc: Math.min(2.2, Math.min(r.hx, r.hz) * 0.4), top, k: 1, R: MAX_REACH, group, main };
    pad.k = Math.max(1.1, Math.min(1.9, this.terrain.slopeAt(r.x, r.z) + 0.75));
    // Alcance: até onde o talude encontra o relevo, sem tocar em muralhas nem casas.
    const ring = this.outline(pad), c = Math.cos(pad.rot), s = Math.sin(pad.rot);
    const free = this.clearance ? this.clearance(pad.x, pad.z) - Math.hypot(pad.hx, pad.hz) - 1 : Infinity;
    let meet = 0;
    for (let i = 0; i < ring.length; i += 2) for (let d = MAX_REACH; d > meet; d -= 1) {
      const q = ring[i], lx = q.x + q.nx * d, lz = q.z + q.nz * d;
      const h = this.terrain.baseAt(pad.x + lx * c + lz * s, pad.z - lx * s + lz * c);
      if (Math.abs(this.clamp(pad, d, h) - h) > 0.05) { meet = d; break; }
    }
    pad.R = Math.max(2.5, Math.min(MAX_REACH, meet / 0.62 + 1.5, free));
    this.list.add(pad);
    this.touch(pad);
    return pad;
  }

  remove(p: Pad) { this.list.delete(p); this.padGeo.delete(p); this.touch(p); }

  /** Raio (m) de terra mexida à volta do centro. */
  reach(p: Pad) { return Math.hypot(p.hx, p.hz) + p.R; }

  private touch(p: Pad) {
    this.dirty.push({ x: p.x, z: p.z, r: this.reach(p), zone: zoneOf(p) });
    this.index.clear();
    for (const q of this.list) {
      const r = this.reach(q) + 1;
      for (let i = Math.floor((q.x - r) / CELL); i <= Math.floor((q.x + r) / CELL); i++)
        for (let j = Math.floor((q.z - r) / CELL); j <= Math.floor((q.z + r) / CELL); j++) {
          const k = `${i},${j}`, l = this.index.get(k);
          if (l) l.push(q); else this.index.set(k, [q]);
        }
    }
  }

  private nearby(x: number, z: number) { return this.list.size ? this.index.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) : undefined; }

  /** Distância (m) ao bordo do retângulo de cantos redondos; negativa por dentro. */
  private sdf(p: Pad, x: number, z: number): number {
    const dx = x - p.x, dz = z - p.z, c = Math.cos(p.rot), s = Math.sin(p.rot);
    const qx = Math.abs(dx * c - dz * s) - (p.hx - p.rc), qz = Math.abs(dx * s + dz * c) - (p.hz - p.rc);
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - p.rc;
  }

  /** Muro e talude: a altura h não pode fugir do terreiro mais do que isto, à distância d dele. */
  private clamp(p: Pad, d: number, h: number) {
    const run = p.k * Math.max(0, d - 0.5);
    return Math.min(p.top + CUT + run, Math.max(p.top - FILL - run, h));
  }

  /** O terreiro que cobre este ponto (o do próprio edifício manda sobre os anexos). */
  private cover(x: number, z: number): Pad | null {
    const near = this.nearby(x, z);
    if (!near) return null;
    let best: Pad | null = null, gap: Pad | null = null;
    const close: Pad[] = [];
    for (const p of near) {
      const d = this.sdf(p, x, z);
      if (d <= 0) { if (!best || (p.main && !best.main)) best = p; }
      else if (d < 2.6) {
        // Nesga entre dois terreiros do mesmo edifício: também é chão liso.
        if (close.some(q => q.group === p.group)) gap = p;
        close.push(p);
      }
    }
    return best ?? gap;
  }

  inside(x: number, z: number) { return !!this.cover(x, z); }

  /** Altura do chão com as obras, a partir da altura h do relevo. */
  apply(x: number, z: number, h: number): number {
    const near = this.nearby(x, z);
    if (!near) return h;
    const c = this.cover(x, z);
    if (c) return c.top;
    const at: [number, Pad][] = [];
    for (const p of near) { const d = this.sdf(p, x, z); if (d < p.R) at.push([d, p]); }
    if (at.length > 1) at.sort((a, b) => b[0] - a[0]); // o mais próximo tem a última palavra
    for (const [d, p] of at) h += (this.clamp(p, d, h) - h) * (1 - smoothstep(p.R * 0.62, p.R, d));
    return h;
  }

  /** Altura para quem anda: como o chão, mas com uma rampa curta a subir para cada terreiro. */
  groundAt(x: number, z: number): number {
    const h = this.terrain.heightAt(x, z), near = this.nearby(x, z);
    if (!near) return h;
    let best = RAMP, top = h;
    for (const p of near) { const d = this.sdf(p, x, z); if (d <= 0) return h; if (d < best) { best = d; top = p.top; } }
    return h + (top - h) * (1 - smoothstep(0, RAMP, best));
  }

  // ---------- Malhas ----------

  /** Refaz o que mudou desde a última vez (chamado uma vez por frame, no fim). */
  flush() {
    if (!this.dirty.length) return;
    const hit = (x: number, z: number, r: number) => this.dirty.some(d => Math.hypot(d.x - x, d.z - z) < d.r + r);
    for (const zone of new Set(this.dirty.map(d => d.zone))) {
      let Z = this.zones.get(zone);
      if (!Z) this.zones.set(zone, Z = { cells: new Map() });
      const list = [...this.list].filter(p => zoneOf(p) === zone), cells = new Set<number>();
      for (const p of list) {
        if (!this.padGeo.has(p) || hit(p.x, p.z, this.reach(p))) this.padGeo.set(p, { floor: this.floor(p), wall: this.wall(p) });
        for (const k of this.terrain.cellsIn(p.x, p.z, this.reach(p))) cells.add(k);
      }
      for (const k of Z.cells.keys()) if (!cells.has(k)) Z.cells.delete(k);
      for (const k of cells) {
        const b = this.terrain.cellBox(k);
        if (!Z.cells.has(k) || hit((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2)) Z.cells.set(k, this.fine(k));
      }
      const geo = list.map(p => this.padGeo.get(p)!);
      Z.ground = this.merge(Z.ground, 'terreno_obras', [...Z.cells.values(), ...geo.map(g => g.floor)], true);
      Z.walls = this.merge(Z.walls, 'muros_socalco', geo.map(g => g.wall), false);
      // O talude também faz sombra; sem ele, a sombra do muro parecia a de uma corda no ar.
      for (const m of [Z.walls, Z.ground]) if (m) this.look.addCaster(m);
    }
    this.terrain.hideCells(new Set([...this.zones.values()].flatMap(z => [...z.cells.keys()])));
    const ds = this.dirty;
    this.dirty = [];
    for (const d of ds) this.onChange?.(d.x, d.z, d.r + 2);
  }

  private merge(old: Mesh | undefined, name: string, parts: Piece[], soil: boolean): Mesh | undefined {
    old?.dispose();
    let nv = 0, ni = 0;
    for (const p of parts) { nv += p.pos.length / 3; ni += p.idx.length; }
    if (!nv) return undefined;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 4), spl = new Float32Array(soil ? nv * 4 : 0), idx = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const p of parts) {
      pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); uv.set(p.uv, v * 2); col.set(p.col, v * 4);
      if (soil) spl.set(p.spl, v * 4);
      for (const q of p.idx) idx[i++] = q + v;
      v += p.pos.length / 3;
    }
    const m = new Mesh(name, this.scene), vd = new VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.colors = col; vd.indices = idx;
    vd.applyToMesh(m, false);
    if (soil) m.setVerticesData('splat', spl, false, 4);
    m.material = soil ? this.terrain.mesh.material : this.wallMat;
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.look.addReceiver(m, soil);
    return m;
  }

  /** Quadrícula do terreno em malha fina. Debaixo dos taludes e terreiros afunda-se, para não furar o que se desenha por cima. */
  private fine(k: number): Piece {
    const T = this.terrain, b = T.cellBox(k), g = piece(), s: number[] = [];
    const nx = Math.ceil((b.x1 - b.x0) / 2), nz = Math.ceil((b.z1 - b.z0) / 2);
    const sx = (b.x1 - b.x0) / nx, sz = (b.z1 - b.z0) / nz;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = b.x0 + sx * i, z = b.z1 - sz * j;
      let y = T.heightAt(x, z);
      if (this.nearby(x, z)?.some(p => this.sdf(p, x, z) < p.R * 0.85)) {
        for (let u = -2; u <= 2; u++) for (let w = -2; w <= 2; w++) y = Math.min(y, T.heightAt(x + (u * sx) / 2, z + (w * sz) / 2));
        y -= 0.2;
      }
      T.sample(x, z, s);
      g.pos.push(x, y, z); g.nor.push(s[6], s[7], s[8]); g.uv.push(x / 9, z / 9);
      g.col.push(s[0], s[1], s[2], 1); g.spl.push(s[3], s[4], s[5], 0);
      // mesma diagonal que a malha grande
      if (i && j) { const e = j * (nx + 1) + i, a = e - nx - 2, bb = a + 1, d = e - 1; g.idx.push(a, d, bb, bb, d, e); }
    }
    return g;
  }

  /** Contorno local (sentido anti-horário visto de cima), com pontos a cada ~1,5 m e a normal para fora. */
  private outline(p: Pad): { x: number; z: number; nx: number; nz: number }[] {
    const pts: { x: number; z: number; nx: number; nz: number }[] = [];
    const corners: [number, number, number][] = [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]];
    for (const [sx, sz, a0] of corners) {
      const cx = sx * (p.hx - p.rc), cz = sz * (p.hz - p.rc);
      for (let k = 0; k <= 5; k++) {
        const a = a0 + (k / 5) * (Math.PI / 2);
        pts.push({ x: cx + Math.cos(a) * p.rc, z: cz + Math.sin(a) * p.rc, nx: Math.cos(a), nz: Math.sin(a) });
      }
    }
    // reamostra os lados retos para o pé do muro seguir o terreno
    const out: typeof pts = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, l = Math.hypot(nx, nz) || 1;
        out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: nx / l, nz: nz / l });
      }
    }
    return out;
  }

  /** Terreiro plano (terra batida ao meio, erva para as bordas) e talude à volta, até ao relevo. */
  private floor(p: Pad): Piece {
    const T = this.terrain, c = Math.cos(p.rot), s = Math.sin(p.rot), g = piece(), smp: number[] = [];
    const W = (lx: number, lz: number): [number, number] => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
    const ring = this.outline(p), N = ring.length;
    const RINGS = [0, 0.45, 0.8, 1];
    for (const t of RINGS) for (const q of ring) {
      const [x, z] = W(q.x * t, q.z * t);
      T.sample(x, z, smp);
      // terra batida no meio do terreiro, erva para as bordas; onde outro terreiro manda, este esconde-se
      const dirt = 1 - t * t, o = this.cover(x, z);
      g.pos.push(x, o && o !== p && Math.abs(o.top - p.top) > 0.01 ? Math.min(p.top, o.top) - 0.3 : p.top, z);
      g.nor.push(0, 1, 0); g.uv.push(x / 9, z / 9); g.col.push(smp[0], smp[1], smp[2], 1);
      g.spl.push(smp[3] * (1 - dirt) + 0.12 * dirt, smp[4] * (1 - dirt) + 0.62 * dirt, smp[5] * (1 - dirt) * 0.3, 0);
    }
    const strips = (from: number, rows: number) => {
      for (let r = 0; r < rows - 1; r++) for (let i = 0; i < N; i++) {
        const a = from + r * N + i, b = from + r * N + ((i + 1) % N), d = a + N, e = b + N;
        g.idx.push(a, d, b, b, d, e); // mesmo sentido que a malha do terreno (face para cima)
      }
    };
    strips(0, RINGS.length);

    // Talude.
    const D = [0.02, 0.5, 1.2, 2.2, 3.4, 5, 7, 9.5, 12.5, MAX_REACH].filter(d => d < p.R - 0.4);
    D.push(p.R);
    const from = g.pos.length / 3, first = g.idx.length, soil: number[] = [];
    for (const d of D) for (const q of ring) {
      const [x, z] = W(q.x + q.nx * d, q.z + q.nz * d);
      const base = T.baseAt(x, z), o = this.cover(x, z);
      const road = !o && this.onRoad?.(x, z);
      const y = o ? (Math.abs(o.top - p.top) < 0.01 ? o.top - 0.03 : Math.min(o.top, p.top) - 0.6) : road ? this.groundAt(x, z) - 0.04 : T.heightAt(x, z) + 0.02;
      g.pos.push(x, y, z); g.uv.push(x / 9, z / 9);
      T.sample(x, z, smp);
      const cut = smoothstep(0.3, 2, base - y), fill = smoothstep(0.3, 2, y - base), moved = Math.max(cut, fill);
      // corte: terra e rocha à vista, com manchas; aterro: erva com alguma terra
      const n = 0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.55) * Math.sin(z * 0.8 - x * 0.35);
      const dirt = Math.min(0.75, cut * (0.3 + 0.4 * n) + fill * 0.18 * n + 0.3 * (1 - smoothstep(0, 1.6, d)));
      const rock = cut * 0.45 * (1 - n) + smp[5] * (1 - moved * 0.7);
      g.spl.push(smp[3] * (1 - moved), Math.max(dirt, smp[4] * (1 - moved)), rock, 0);
      g.col.push(smp[0], smp[1], smp[2], 1);
      soil.push(smp[6], smp[7], smp[8], Math.max(moved, d < 1 ? 0.5 : 0));
    }
    strips(from, D.length);
    // Normais do talude, esbatidas para as do relevo onde a obra acaba.
    const own: number[] = [];
    VertexData.ComputeNormals(g.pos, g.idx.slice(first), own);
    for (let i = 0; i < soil.length; i += 4) {
      const v = (from + i / 4) * 3, w = soil[i + 3], f = own[v + 1] < 0 ? -1 : 1;
      const x = own[v] * f * w + soil[i] * (1 - w), y = own[v + 1] * f * w + soil[i + 1] * (1 - w), z = own[v + 2] * f * w + soil[i + 2] * (1 - w), l = Math.hypot(x, y, z) || 1;
      g.nor.push(x / l, y / l, z / l);
    }
    return g;
  }

  /** Muro de pedra seca: segura o corte do lado de cima e o aterro do lado de baixo; abre onde passa a estrada. */
  private wall(p: Pad): Piece {
    const T = this.terrain, c = Math.cos(p.rot), s = Math.sin(p.rot), g = piece();
    const ring = this.outline(p), N = ring.length;
    const LIP = 0.16, CAP = 0.3, ROWS = 4; // por ponto: dentro-baixo, dentro-cima, fora-cima, pé
    const open: boolean[] = [];
    let run = 0;
    for (let i = 0; i <= N; i++) {
      const q = ring[i % N], prev = ring[(i + N - 1) % N];
      if (i > 0) run += Math.hypot(q.x - prev.x, q.z - prev.z);
      const nx = q.nx * c + q.nz * s, nz = -q.nx * s + q.nz * c;
      const ox = p.x + q.x * c + q.z * s, oz = p.z - q.x * s + q.z * c;
      const px = ox + nx * 0.6, pz = oz + nz * 0.6;
      open.push(this.inside(px, pz) || !!this.onRoad?.(ox + nx * 1.2, oz + nz * 1.2) || !!this.onRoad?.(ox, oz));
      const out = T.heightAt(px, pz);
      const up = Math.max(0, Math.min(CUT + 0.1, out - p.top)), down = Math.max(0, p.top - out);
      const y1 = p.top + up + LIP, ft = 0.06 + down * 0.16;
      const bx = ox + nx * ft, bz = oz + nz * ft, by = Math.min(p.top - 0.05, out - 0.5);
      const u = run / 2.2;
      g.pos.push(ox - nx * CAP, p.top - 0.05, oz - nz * CAP, ox - nx * CAP, y1, oz - nz * CAP, ox + nx * 0.06, y1, oz + nz * 0.06, bx, by, bz);
      g.uv.push(u, 0, u, (up + LIP) / 2.2, u, (up + LIP + CAP) / 2.2, u, (up + LIP + CAP + y1 - by) / 2.2);
      // capeado mais claro; o pé do muro escurece junto à terra
      for (const k of [up > 0.3 ? 0.8 : 1.02, 1.12, 1.05, 0.66]) g.col.push(1.08 * k, 1.04 * k, 0.98 * k, 1);
    }
    for (let i = 0; i < N; i++) {
      if (open[i] || open[i + 1]) continue;
      const a = i * ROWS, b = (i + 1) * ROWS;
      for (let k = 0; k < ROWS - 1; k++) g.idx.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
    }
    VertexData.ComputeNormals(g.pos, g.idx, g.nor);
    return g;
  }
}
