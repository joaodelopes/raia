import { Color3, Mesh, Vector3, type Scene } from '@babylonjs/core';
import { Builder, C, tag, v, type RGB } from '../builder';
import type { Flags } from '../flags';
import type { Look } from '../look';
import { kitRef } from '../models';
import { bastionShape, type BastionLot } from '../sim/bastion';
import type { Building, Game, Vec2 } from '../sim/game';
import type { Vegetation } from '../vegetation';
import type { Cannons, Gun } from './cannons';
import type { Puffs } from './pops';

/** Altura (m) do terrapleno acima do chão da muralha, e do parapeito acima dele; numa encosta, a escarpa não passa muito de TALL. */
const RISE = 5.6, WALLTOP = 1.45, TALL = 11;
/** Inclinação da escarpa (metros para fora por metro de altura) e espessura do parapeito. */
const BATTER = 0.17;
export const THICK = 2.3;
/** Meia largura de uma canhoneira e onde ficam, ao longo de cada face e de cada flanco. */
const GAP = 0.95;
export const FACE = [0.2, 0.5, 0.8], FLANK = [0.52];
/** Até onde (m) os canhões dos baluartes fazem fogo, e de quantos em quantos segundos. */
const RANGE = 330, RELOAD = 5.5;

/** Escarpa: fiadas da mais funda (húmida, com musgo) à de cima, lavada pelo sol. */
const SCARP: RGB[] = [[0.36, 0.35, 0.25], [0.49, 0.44, 0.35], [0.56, 0.5, 0.41], [0.52, 0.465, 0.38]].map(c => tag(c as RGB, 'pedra'));
export const STONE = SCARP[2], QUOIN: RGB = tag([0.74, 0.68, 0.58], 'cal'), CORDON: RGB = tag([0.78, 0.71, 0.6], 'cal');
export const GRASS: RGB = tag([0.36, 0.52, 0.17], 'folha'), EARTH: RGB = tag([0.66, 0.5, 0.32], 'rocha'), PLANK: RGB = tag([0.62, 0.45, 0.28], 'madeira'), IRON: RGB = [0.13, 0.13, 0.15];

interface Work { mesh: Mesh; guard?: Mesh; top: number; base: number; built: number; guns: Gun[]; mounted: number; flag?: () => void; tip: Vec2; dust: number }
type Shape = Pick<BastionLot, 'i' | 'j' | 'r' | 'back'>;

/** Um pano de fortificação, visto de cima: começa em `a`, segue por `t` e olha para `n`; nas pontas, `ka` e `kb` seguem a bissetriz. */
export interface Edge { a: Vec2; len: number; t: Vec2; n: Vec2; ka: number; kb: number; face: boolean; holes: number[] }

/** Os panos entre pontos seguidos: um traçado aberto, virado para longe de `mid`, ou (sem `mid`) um fechado, virado para fora. */
export function edgesOf(P: Vec2[], mid?: Vec2): Edge[] {
  const n = P.length, closed = !mid, turn = P.reduce((s, p, k) => { const q = P[(k + 1) % n]; return s + p.x * q.z - q.x * p.z; }, 0) > 0;
  const out = Array.from({ length: closed ? n : n - 1 }, (_, k): Edge => {
    const a = P[k], q = P[(k + 1) % n], len = Math.hypot(q.x - a.x, q.z - a.z), t = { x: (q.x - a.x) / len, z: (q.z - a.z) / len };
    const right = { x: t.z, z: -t.x }, out = mid ? right.x * ((a.x + q.x) / 2 - mid.x) + right.z * ((a.z + q.z) / 2 - mid.z) > 0 : turn;
    return { a, len, t, n: out ? right : { x: -right.x, z: -right.z }, ka: 0, kb: 0, face: false, holes: [] };
  });
  for (let k = 0; k < (closed ? n : out.length - 1); k++) {
    const e = out[k], f = out[(k + 1) % out.length], m = { x: e.n.x + f.n.x, z: e.n.z + f.n.z }, d = m.x * e.n.x + m.z * e.n.z;
    e.kb = (m.x * e.t.x + m.z * e.t.z) / d; f.ka = (m.x * f.t.x + m.z * f.t.z) / d;
  }
  return out;
}
/** Ponto de um pano a `s` metros do começo e `d` metros para fora. */
export const on = (e: Edge, s: number, d: number): Vec2 => { const k = e.ka + (e.kb - e.ka) * (s / e.len); return { x: e.a.x + e.t.x * s + (e.n.x + e.t.x * k) * d, z: e.a.z + e.t.z * s + (e.n.z + e.t.z * k) * d }; };

/** Ergue os panos até à altura `T`: escarpa em talude desde o chão `g`, cordão, parapeito com canhoneiras e silhares nos `corners`. */
export function bulwark(b: Builder, edges: Edge[], corners: [Edge, Edge][], T: number, g: (x: number, z: number) => number) {
  const I = Builder.mat(v(0, 0, 0), v(1, 1, 1));
  const foot = (e: Edge, s: number) => { let d = 0, y = 0; for (let i = 0; i < 3; i++) { const p = on(e, s, d); y = g(p.x, p.z) - 0.8; d = Math.max(0, T - y) * BATTER; } const p = on(e, s, d); return v(p.x, y, p.z); };
  const V = (p: Vec2, y: number) => v(p.x, y, p.z);
  for (const e of edges) {
    const out = v(e.n.x, 0.15, e.n.z), N = Math.max(2, Math.ceil(e.len / 3.4));
    for (let i = 0; i < N; i++) {
      const s0 = (e.len * i) / N, s1 = (e.len * (i + 1)) / N, f0 = foot(e, s0), f1 = foot(e, s1);
      const t0 = V(on(e, s0, 0), T), t1 = V(on(e, s1, 0), T), R = Math.max(1, Math.round((T - (f0.y + f1.y) / 2) / 3)), at = (a: Vector3, t: Vector3, k: number) => Vector3.Lerp(a, t, k / R);
      for (let k = 0; k < R; k++) {
        const p = [at(f0, t0, k), at(f1, t1, k), at(f1, t1, k + 1), at(f0, t0, k + 1)], c = k === 0 ? SCARP[0] : k === 1 && R > 2 ? SCARP[1] : SCARP[2 + ((i + k) % 2)];
        b.poly(p, out, c, I, p.flatMap((q, n) => [n === 0 || n === 3 ? s0 : s1, q.y - T]));
      }
    }
    // Cordão: o rolo de cantaria que separa a escarpa do parapeito.
    const up = v(0, 1, 0), a0 = on(e, 0, 0.42), a1 = on(e, e.len, 0.42), i0 = on(e, 0, -0.1), i1 = on(e, e.len, -0.1);
    b.poly([V(a0, T - 0.28), V(a1, T - 0.28), V(a1, T + 0.24), V(a0, T + 0.24)], out, CORDON, I);
    b.poly([V(a0, T + 0.24), V(a1, T + 0.24), V(i1, T + 0.3), V(i0, T + 0.3)], up, CORDON, I);
    b.poly([V(a0, T - 0.28), V(a1, T - 0.28), V(i1, T - 0.62), V(i0, T - 0.62)], v(e.n.x, -1, e.n.z), CORDON, I);
    // Parapeito de terra vestido de pedra, cortado pelas canhoneiras.
    const holes = e.holes.map(k => k * e.len), cuts = [0, ...holes.flatMap(h => [h - GAP, h + GAP]), e.len];
    for (let i = 0; i < cuts.length; i += 2) {
      const s0 = cuts[i], s1 = cuts[i + 1], H = T + WALLTOP, sk = (s: number, d: number) => (s === 0 || s === e.len ? s : s + (s === s0 ? -1 : 1) * d * 0.16);
      const a = on(e, s0, 0), q = on(e, s1, 0), c = on(e, sk(s1, -0.6), -0.18), d = on(e, sk(s0, -0.6), -0.18), c2 = on(e, sk(s1, -THICK), -THICK), d2 = on(e, sk(s0, -THICK), -THICK);
      b.poly([V(a, T + 0.2), V(q, T + 0.2), V(c, H), V(d, H)], out, STONE, I);
      b.poly([V(d, H), V(c, H), V(c2, H + 0.32), V(d2, H + 0.32)], up, GRASS, I);
      b.poly([V(d2, T), V(c2, T), V(c2, H + 0.32), V(d2, H + 0.32)], v(-e.n.x, 0, -e.n.z), EARTH, I);
      b.poly([V(a, T + 0.2), V(d, H), V(d2, H + 0.32), V(d2, T)], v(-e.t.x, 0, -e.t.z), QUOIN, I);
      b.poly([V(q, T + 0.2), V(c, H), V(c2, H + 0.32), V(c2, T)], v(e.t.x, 0, e.t.z), QUOIN, I);
    }
  }
  // Silhares nos cantos de fora: compridos e curtos, à vez.
  for (const [e, f] of corners) {
    const bot = foot(f, 0), top = V(on(f, 0, 0), T), h = top.y - bot.y, n = Math.max(2, Math.round(h / 0.95));
    for (let i = 0; i < n; i++) for (const [q, s, from] of [[e, -1, e.len], [f, 1, 0]] as const) {
      const long = (i % 2 === 0) === (s > 0) ? 1.9 : 1.1, y0 = bot.y + (h * i) / n + 0.03, y1 = bot.y + (h * (i + 1)) / n - 0.03, at = (u: number, y: number) => V(on(q, from + s * u, (T - y) * BATTER + 0.09), y);
      b.poly([at(0, y0), at(long, y0), at(long, y1), at(0, y1)], v(q.n.x, 0.15, q.n.z), QUOIN, I);
      b.poly([at(0, y1), at(long, y1), V(on(q, from + s * long, (T - y1) * BATTER - 0.05), y1), V(on(q, from, (T - y1) * BATTER - 0.05), y1)], v(0, 1, 0), QUOIN, I);
    }
  }
}

/**
 * Os baluartes: escarpas de pedra em talude que descem até ao chão que houver, cordão, parapeito de terra com
 * canhoneiras, guarita no bico e as peças a postos. A forma sai do traçado da muralha (sim/bastion.ts).
 */
export class Bastions {
  private works = new Map<number, Work>();
  private reload = new Map<string, number>();
  private guardKit = kitRef.edif?.index('guarita') ?? -1;

  constructor(private scene: Scene, private look: Look, private game: Game, private ground: (x: number, z: number) => number,
    private flags: Flags, private cannons: Cannons, private puffs: Puffs, private veg?: Vegetation) {}

  /** Constrói a malha de um baluarte, com a origem em `at`. */
  private model(name: string, l: Shape, at: Vec2): { mesh: Mesh; top: number; low: number; guns: Gun[]; tip: Vec2; out: Vec2 } {
    const shape = bastionShape(this.game, l), P = shape.map(p => ({ x: p.x - at.x, z: p.z - at.z })), g = (x: number, z: number) => this.ground(x + at.x, z + at.z);
    const mid = { x: (P[1].x + P[2].x + P[3].x + P[4].x + P[5].x) / 5, z: (P[1].z + P[2].z + P[3].z + P[4].z + P[5].z) / 5 };
    // O terrapleno fica à altura do adarve, ou acima do ponto mais alto do chão que ocupa.
    let high = -Infinity, low = Infinity;
    for (const p of P) for (const k of [0, 0.35, 0.7, 1]) { const h = g(mid.x + (p.x - mid.x) * k, mid.z + (p.z - mid.z) * k); high = Math.max(high, h); low = Math.min(low, h); }
    const T = Math.max(Math.min(g(P[0].x, P[0].z) + RISE, low + TALL), high + 1.6), b = new Builder(), I = Builder.mat(v(0, 0, 0), v(1, 1, 1)), guns: Gun[] = [];
    // Flanco, face, face, flanco.
    const edges = edgesOf(P.slice(1, 6), mid);
    edges.forEach((e, k) => { e.face = k === 1 || k === 2; e.holes = e.face ? FACE : FLANK; });
    bulwark(b, edges, [[edges[0], edges[1]], [edges[1], edges[2]], [edges[2], edges[3]]], T, g);
    for (const e of edges) if (e.face) {
      // Plataforma de tábuas e pilha de balas por trás da canhoneira do meio.
      const s = e.len / 2, yaw = Math.atan2(e.n.x, e.n.z), p = on(e, s, -2.9), w = on(e, s, -4.2), k = on(e, s + 2.6, -3.6);
      b.box(v(w.x, T + 0.09, w.z), v(3, 0.18, 5.4), PLANK, yaw);
      guns.push({ x: p.x + at.x, y: T + 0.18, z: p.z + at.z, yaw });
      for (const [dx, dz, y] of [[-0.24, -0.24, 0], [0.24, -0.24, 0], [-0.24, 0.24, 0], [0.24, 0.24, 0], [0, 0, 0.34]]) b.blob(v(k.x + dx, T + 0.24 + y, k.z + dz), v(0.48, 0.48, 0.48), IRON, 0, 1);
    }
    // Terrapleno: erva à volta e terra batida ao meio.
    const c0 = v(mid.x, T + 0.05, mid.z), ring = P.map(p => v(p.x, T, p.z));
    ring.forEach((p, k) => b.poly([v(mid.x, T, mid.z), p, ring[(k + 1) % ring.length]], v(0, 1, 0), GRASS, I));
    const inner = P.map(p => Vector3.Lerp(c0, v(p.x, T + 0.05, p.z), 0.62));
    inner.forEach((p, k) => b.poly([c0, p, inner[(k + 1) % inner.length]], v(0, 1, 0), EARTH, I));
    const mesh = b.build(name, this.scene);
    mesh.isPickable = false; mesh.position.set(at.x, 0, at.z);
    const tl = Math.hypot(P[3].x, P[3].z) || 1, dir = { x: P[3].x - mid.x, z: P[3].z - mid.z }, dl = Math.hypot(dir.x, dir.z) || tl;
    return { mesh, top: T, low, guns, tip: { x: shape[3].x, z: shape[3].z }, out: { x: dir.x / dl, z: dir.z / dl } };
  }

  /** Um baluarte ainda por construir, para mostrar onde vai ficar. */
  ghost(l: BastionLot): Mesh {
    const { mesh } = this.model('fantasma_baluarte', l, l);
    for (const m of [mesh, ...mesh.getChildMeshes()] as Mesh[]) { m.renderingGroupId = 1; m.renderOverlay = true; }
    return mesh;
  }

  private raise(b: Building): Work {
    const [i, j, r] = b.lot!, { mesh, top, low, guns, tip, out } = this.model(`baluarte_${b.id}`, { i, j, r, back: b.back ?? [0, 0] }, b);
    this.look.addCaster(mesh); this.look.addReceiver(mesh);
    let guard: Mesh | undefined;
    if (kitRef.edif && this.guardKit >= 0) {
      guard = kitRef.edif.single(this.guardKit, C.barraAzul, this.scene, `guarita_${b.id}`);
      guard.isPickable = false; guard.position.set(tip.x - b.x - out.x * 0.5, top - 1.5, tip.z - b.z - out.z * 0.5); guard.rotation.y = Math.atan2(out.x, out.z); guard.parent = mesh;
      this.look.addCaster(guard); this.look.addReceiver(guard);
    }
    this.veg?.clearAround(b.x, b.z, 23);
    this.veg?.clearAround(tip.x, tip.z, 9);
    return { mesh, guard, top, base: top - low + 3, built: -1, guns, mounted: 0, tip, dust: 0 };
  }

  sync(dt: number) {
    const alive = new Set<number>();
    for (const b of this.game.s.buildings) {
      if (b.type !== 'baluarte') continue;
      alive.add(b.id);
      let w = this.works.get(b.id);
      if (!w) this.works.set(b.id, w = this.raise(b));
      if (w.built !== b.built) {
        // Sobe do chão com a obra; no fim, pó e bandeira.
        const done = b.built >= 1;
        w.mesh.position.y = -w.base * (1 - b.built) ** 2;
        w.mesh.setEnabled(b.built > 0); w.guard?.setEnabled(done); // a guarita é a última pedra
        if (done && w.built >= 0) for (const g of w.guns) this.puffs.ring(g.x, w.top, g.z, 5, 14);
        if (done) w.flag ??= this.flags.add([{ x: b.x, y: w.top, z: b.z, size: 1.5, royal: true }]);
        w.built = b.built;
      }
      // Pó à volta enquanto se trabalha.
      if (b.built > 0 && b.built < 1 && (w.dust -= dt) < 0) { w.dust = 0.5 + Math.random() * 0.6; const g = w.guns[Math.random() < 0.5 ? 0 : 1], k = Math.random(), x = g.x + (w.tip.x - g.x) * k, z = g.z + (w.tip.z - g.z) * k; this.puffs.ring(x, Math.max(this.ground(x, z), w.top + w.mesh.position.y), z, 2.6, 7); }
      if (w.mounted !== (b.guns ?? 0)) {
        const more = (b.guns ?? 0) > w.mounted && dt > 0;
        w.mounted = b.guns ?? 0;
        this.cannons.set(`baluarte_${b.id}`, w.guns.slice(0, w.mounted));
        if (more) { const g = w.guns[w.mounted - 1]; this.puffs.ring(g.x, g.y, g.z, 1.6, 8); }
      }
    }
    for (const [id, w] of this.works) if (!alive.has(id)) {
      w.flag?.(); this.cannons.set(`baluarte_${id}`, []);
      for (const m of [w.guard, w.mesh]) if (m) { this.look.removeCaster(m); m.dispose(); }
      this.works.delete(id);
    }
    if (dt > 0) this.battle(dt);
  }

  /** Com pólvora, os baluartes respondem a quem estiver ao alcance: primeiro aos canhões do acampamento. */
  private battle(dt: number) {
    const { s, powder } = this.game, foes = s.raids;
    if (!foes.length || !powder) return;
    for (const [id, w] of this.works) for (let i = 0; i < w.mounted; i++) {
      const g = w.guns[i], key = `${id}.${i}`, left = (this.reload.get(key) ?? 1 + Math.random() * RELOAD) - dt;
      this.reload.set(key, left);
      if (left > 0) continue;
      const r = foes.filter(q => { const dx = q.x - g.x, dz = q.z - g.z, d = Math.hypot(dx, dz); return d < RANGE && d > 14 && (dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw)) / d > 0.1; }).sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
      if (!r) continue;
      this.reload.set(key, RELOAD * (0.8 + Math.random() * 0.5));
      const a = Math.random() * 6.28, q = { x: r.x + Math.cos(a) * 9 * Math.random(), z: r.z + Math.sin(a) * 9 * Math.random() }, to = { ...q, y: this.ground(q.x, q.z) + 0.3 };
      this.cannons.fire(`baluarte_${id}`, i, to, () => this.cannons.dust(to));
    }
  }

  /** Avermelha ou não o baluarte que se está a colocar. */
  static paint(m: Mesh, ok: boolean) { for (const q of [m, ...m.getChildMeshes()] as Mesh[]) { q.overlayColor = ok ? new Color3(0.45, 1, 0.3) : new Color3(1, 0.12, 0.06); q.overlayAlpha = ok ? 0.16 : 0.5; } }
}
