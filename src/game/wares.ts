import { Mesh, Scene, Vector3 } from '@babylonjs/core';
import { Builder, v, type RGB } from '../builder';
import type { Look } from '../look';
import type { BuildingType, Resource } from '../sim/data';
import { HEAP } from '../sim/doing';

type P3 = [x: number, y: number, z: number, yaw?: number];
/** Como se arruma cada mercadoria: em pirâmide deitada, de pé em duas filas, em colunas, em camadas ou encostada em fila. */
const LAY: Record<'pyramid' | 'rows' | 'columns' | 'layers' | 'line', (w: number, h: number) => P3[]> = {
  pyramid: (w, h) => [[-w, 0, 0], [0, 0, 0], [w, 0, 0], [-w / 2, h, 0], [w / 2, h, 0], [0, 2 * h, 0]],
  rows: (w, h) => [[-w, 0, w * 0.45], [0, 0, w * 0.5], [w, 0, w * 0.42], [-w / 2, 0, -w * 0.5, 1], [w / 2, 0, -w * 0.48, 2], [0, h, 0.1, 0.6]],
  columns: (w, h) => [[-w / 2, 0, 0], [w / 2, 0, 0.1, 1], [-w / 2, h, 0.04, 2], [w / 2, h, 0.06, 0.4], [-w / 2, 2 * h, 0, 1.4], [w / 2, 2 * h, 0.1, 3]],
  layers: (_w, h) => [0, 1, 2, 3, 4, 5].map(k => [(k % 2) * 0.12 - 0.06, k * h, ((k * 7) % 3) * 0.06, k % 2 ? 0.09 : -0.07]),
  line: w => [0, 1, 2, 3, 4, 5].map(k => [(k - 2.5) * w, 0, (k % 2) * 0.12, 0])
};

const WOOD: RGB = [0.72, 0.45, 0.22], RIM: RGB = [0.36, 0.22, 0.12], CUT: RGB = [1, 0.8, 0.5], GOLD: RGB = [1, 0.8, 0.18], IRON: RGB = [0.34, 0.36, 0.42];

/** Uma peça de cada mercadoria (assente no chão, com cerca de um metro) e como se arruma. */
const GOODS: Record<Resource, [make: (b: Builder) => void, P3[]]> = {
  madeira: [b => {
    b.cylinderR(new Vector3(0, 0.33, 0), 0.66, 2.3, [0.6, 0.36, 0.19], 8, 0, Math.PI / 2, 0);
    for (const z of [-1.16, 1.16]) { b.cylinderR(new Vector3(0, 0.33, z), 0.56, 0.05, CUT, 8, 0, Math.PI / 2, 0); b.cylinderR(new Vector3(0, 0.33, z * 1.015), 0.24, 0.05, [0.85, 0.58, 0.32], 6, 0, Math.PI / 2, 0); }
  }, LAY.pyramid(0.7, 0.58)],
  pedra: [b => { b.box(v(0, 0.33, 0), v(0.98, 0.66, 1.05), [0.86, 0.84, 0.8], 0.05); b.box(v(0, 0.67, 0), v(0.86, 0.04, 0.92), [0.98, 0.96, 0.92], 0.05); }, LAY.pyramid(1.06, 0.68)],
  cereal: [b => {
    // Um molho atado: aberto em cima, com as espigas a cair.
    b.cylinder(v(0, 0.4, 0), 0.5, 0.8, [0.9, 0.68, 0.24], 8, 0.7); b.cylinder(v(0, 1, 0), 0.36, 0.46, [0.98, 0.78, 0.3], 8, 2.5);
    b.cylinder(v(0, 0.78, 0), 0.46, 0.13, [0.62, 0.36, 0.14], 8); b.cylinder(v(0, 1.26, 0), 0.94, 0.1, [1, 0.86, 0.4], 8, 0.6);
  }, LAY.rows(0.86, 0.95)],
  pao: [b => {
    b.cylinder(v(0, 0.22, 0), 0.72, 0.44, [0.76, 0.52, 0.26], 9, 1.25); b.cylinder(v(0, 0.45, 0), 0.96, 0.08, [0.6, 0.38, 0.17], 9);
    for (const [x, z, y] of [[-0.2, 0.12, 0.52], [0.22, 0.1, 0.52], [0, -0.2, 0.54], [0.02, 0.05, 0.68]]) b.puff(v(x, y, z), v(0.42, 0.28, 0.3), [0.82, 0.47, 0.16], [1, 0.75, 0.36], 1, 0);
  }, LAY.rows(1, 0.5)],
  petiscos: [b => { b.cylinder(v(0, 0.2, 0), 0.92, 0.38, [1, 0.8, 0.32], 12); b.cylinder(v(0, 0.4, 0), 0.8, 0.04, [1, 0.92, 0.62], 12); }, LAY.columns(1.02, 0.42)],
  cortica: [b => { b.box(v(0, 0.1, 0), v(2, 0.18, 1.05), [0.76, 0.46, 0.25]); b.box(v(0, 0.2, 0), v(1.92, 0.05, 0.98), [0.94, 0.68, 0.44]); }, LAY.layers(0, 0.25)],
  azeite: [b => {
    b.cylinder(v(0, 0.24, 0), 0.4, 0.48, [0.86, 0.44, 0.22], 9, 1.75); b.cylinder(v(0, 0.66, 0), 0.7, 0.36, [0.9, 0.5, 0.26], 9, 0.5);
    b.cylinder(v(0, 0.92, 0), 0.32, 0.2, [0.86, 0.44, 0.22], 8, 1.2); b.cylinder(v(0, 1.03, 0), 0.3, 0.07, [0.62, 0.7, 0.16], 8);
  }, LAY.rows(0.84, 0.86)],
  moeda: [b => {
    b.box(v(0, 0.27, 0), v(0.98, 0.54, 0.72), WOOD); for (const x of [-0.36, 0.36]) b.box(v(x, 0.28, 0), v(0.1, 0.57, 0.76), RIM);
    b.puff(v(0, 0.56, 0), v(0.84, 0.3, 0.6), GOLD, [1, 0.95, 0.5], 1, 0);
  }, LAY.rows(1.16, 0.62)],
  armas: [b => {
    // Um escudo encostado à lança.
    b.boxR(v(0, 1.05, 0.16), v(0.09, 2.2, 0.09), WOOD, 0, -0.14, 0); b.cone(v(0, 2.28, 0), 0.24, 0.42, [0.88, 0.92, 0.98], 4);
    b.boxR(v(0, 0.52, -0.06), v(0.66, 0.84, 0.1), [0.2, 0.42, 0.88], 0, -0.16, 0); b.boxR(v(0, 0.53, -0.13), v(0.14, 0.78, 0.05), [1, 0.96, 0.86], 0, -0.16, 0); b.boxR(v(0, 0.6, -0.13), v(0.6, 0.14, 0.05), [1, 0.96, 0.86], 0, -0.16, 0);
  }, LAY.line(0.72, 0)],
  polvora: [b => {
    b.cylinder(v(0, 0.24, 0), 0.62, 0.48, WOOD, 10, 1.16); b.cylinder(v(0, 0.7, 0), 0.72, 0.46, WOOD, 10, 0.86);
    for (const y of [0.2, 0.74]) b.cylinder(v(0, y, 0), 0.76, 0.09, RIM, 10); b.cylinder(v(0, 0.94, 0), 0.54, 0.03, [0.2, 0.18, 0.2], 10);
  }, LAY.rows(0.88, 0.95)],
  canhao: [b => {
    b.cylinderR(v(0, 0.3, 0.05), 0.46, 2.2, [0.95, 0.66, 0.24], 10, 0, Math.PI / 2, 0); for (const [z, d] of [[-1.05, 0.6], [-0.4, 0.55], [0.5, 0.53], [1.12, 0.56]]) b.cylinderR(v(0, 0.3, z), d, 0.13, [0.78, 0.48, 0.14], 10, 0, Math.PI / 2, 0);
    b.cylinderR(v(0, 0.3, 1.2), 0.26, 0.05, IRON, 8, 0, Math.PI / 2, 0);
  }, LAY.pyramid(0.68, 0.52)]
};
/** Tamanho das peças: um pouco exagerado, para se contarem ao longe. */
const SIZE = 1.6;
/** Segundos do salto de uma peça que chega. */
const HOP = 0.5;

/**
 * Onde fica o monte em cada oficina: ao lado do edifício, à frente. [lado, para fora (m), para trás (m)], a contar do canto
 * da frente; sem nada aqui é à direita da porta.
 */
export const SPOT: Partial<Record<BuildingType, [side: 1 | -1, out: number, back: number]>> = { quinta: [-1, -3, -0.4] };

interface Heap { r: Resource; x: number; y: number; z: number; yaw: number; n: number; hop: number }

/** A mercadoria empilhada à porta das oficinas: uma só malha por cada mercadoria, por mais montes que haja. */
export class Wares {
  private heaps = new Map<number, Heap>();
  private meshes = new Map<Resource, { mesh: Mesh; buf: Float32Array }>();
  private stale = new Set<Resource>();

  constructor(private scene: Scene, private look: Look) {}

  /** Põe `n` peças à porta deste edifício (0: nada). `fresh`: a última acabou de chegar. */
  set(id: number, r: Resource, at: { x: number; y: number; z: number; yaw: number }, n: number, fresh = false) {
    const h = this.heaps.get(id);
    if (h && h.n === n && !fresh && h.x === at.x && h.z === at.z) return;
    if (!h && !n) return;
    this.heaps.set(id, { ...at, r, n, hop: fresh ? HOP : 0 }); this.stale.add(r);
  }
  remove(id: number) { const h = this.heaps.get(id); if (h) { this.heaps.delete(id); this.stale.add(h.r); } }

  private mesh(r: Resource) {
    let q = this.meshes.get(r);
    if (q) return q;
    const b = new Builder(); GOODS[r][0](b);
    const mesh = b.build(`monte_${r}`, this.scene);
    mesh.isPickable = false;
    this.look.addCaster(mesh); this.look.addReceiver(mesh);
    this.meshes.set(r, q = { mesh, buf: new Float32Array(0) });
    return q;
  }

  sync(dt: number) {
    for (const h of this.heaps.values()) if (h.hop > 0) { h.hop = Math.max(0, h.hop - dt); this.stale.add(h.r); }
    for (const r of this.stale) this.draw(r);
    this.stale.clear();
  }

  private draw(r: Resource) {
    const list = [...this.heaps.values()].filter(h => h.r === r && h.n > 0), q = this.mesh(r), lay = GOODS[r][1];
    let n = 0;
    const need = list.length * HEAP * 16, grow = q.buf.length < need;
    if (grow) q.buf = new Float32Array(need * 2);
    for (const h of list) for (let k = 0; k < h.n; k++) {
      const [lx, ly, lz, turn = 0] = lay[k], c = Math.cos(h.yaw), s = Math.sin(h.yaw), t = k === h.n - 1 ? h.hop / HOP : 0;
      // A que chega cai do ar e assenta com um tremor.
      const drop = t > 0.55 ? ((t - 0.55) / 0.45) ** 2 * 2.6 : 0, w = t > 0 && t <= 0.55 ? Math.sin(t * 20) * 0.22 * t : 0, sy = SIZE * (1 - w), sx = SIZE * (1 + w * 0.6), a = h.yaw + turn, ca = Math.cos(a), sa = Math.sin(a), o = n++ * 16;
      q.buf.set([ca * sx, 0, -sa * sx, 0, 0, sy, 0, 0, sa * sx, 0, ca * sx, 0, h.x + (lx * c + lz * s) * SIZE, h.y + ly * SIZE + drop, h.z + (lz * c - lx * s) * SIZE, 1], o);
    }
    q.mesh.setEnabled(n > 0);
    if (!n) return;
    if (grow) q.mesh.thinInstanceSetBuffer('matrix', q.buf, 16, false);
    q.mesh.thinInstanceCount = n; q.mesh.thinInstanceBufferUpdated('matrix'); q.mesh.thinInstanceRefreshBoundingInfo(true); // a conta primeiro: só segue para a placa o que conta
  }
}
