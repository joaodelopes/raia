import { idleMatrix, walkMatrix } from './motion';
import { Mesh, Scene } from '@babylonjs/core';
import type { Look } from '../look';
import { kitRef } from '../models';

/**
 * Bichos que dão vida ao campo: porcos pretos no montado, ovelhas merinas e galinhas à porta.
 * Cada rebanho pasta num círculo: anda até um ponto ao acaso, para um pouco, e escolhe outro.
 * Puramente decorativo (a simulação não os conhece); um modelo do Blender por espécie, com instâncias.
 */
export type AnimalKind = 'porco' | 'ovelha' | 'galinha';
const KINDS: AnimalKind[] = ['porco', 'ovelha', 'galinha'];
const SPEED: Record<AnimalKind, number> = { porco: 1.2, ovelha: 0.9, galinha: 1.8 };
const HOP: Record<AnimalKind, number> = { porco: 0.06, ovelha: 0.05, galinha: 0.1 };
const PAUSE: Record<AnimalKind, number> = { porco: 5, ovelha: 7, galinha: 2.5 };
const MAX = 512;

interface Animal { x: number; z: number; tx: number; tz: number; yaw: number; wait: number; hx: number; hz: number; r: number; herd: number; phase: number; /** Segundos de susto. */ scare?: number }

export class Animals {
  private kinds = new Map<AnimalKind, { mesh: Mesh; buf: Float32Array; list: Animal[] }>();
  private seq = 0;
  private time = 0;
  private st: number;

  constructor(scene: Scene, private terrain: { heightAt(x: number, z: number): number }, look: Look, seed = 7) {
    this.st = seed >>> 0;
    const edif = kitRef.edif;
    if (!edif) return;
    for (const kind of KINDS) {
      const k = edif.index(kind);
      if (k < 0) continue;
      const mesh = edif.single(k, [1, 1, 1], scene, `animal_${kind}`);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true; // as instâncias mexem-se a cada frame
      const buf = new Float32Array(16 * MAX);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      mesh.thinInstanceCount = 0;
      look.addCaster(mesh);
      this.kinds.set(kind, { mesh, buf, list: [] });
    }
  }

  private rnd() { this.st = (Math.imul(this.st, 1664525) + 1013904223) >>> 0; return this.st / 4294967296; }

  /** Rebanho de n bichos num círculo de raio r à volta de (x, z). Devolve o id, para o tirar depois. */
  addHerd(kind: AnimalKind, x: number, z: number, n: number, r: number): number {
    const id = ++this.seq;
    const e = this.kinds.get(kind);
    if (!e) return id;
    for (let i = 0; i < n && e.list.length < MAX; i++) {
      const a = this.rnd() * Math.PI * 2, d = Math.sqrt(this.rnd()) * r;
      const ax = x + Math.cos(a) * d, az = z + Math.sin(a) * d;
      e.list.push({ x: ax, z: az, tx: ax, tz: az, yaw: this.rnd() * Math.PI * 2, wait: this.rnd() * PAUSE[kind], hx: x, hz: z, r, herd: id, phase: this.rnd() * 10 });
    }
    return id;
  }

  /** Um bicho ao calhas até `r` metros deste sítio. */
  near(x: number, z: number, r: number): { kind: AnimalKind; x: number; z: number } | null {
    const l = [...this.kinds].flatMap(([kind, e]) => e.list.filter(a => Math.hypot(a.x - x, a.z - z) < r).map(a => ({ kind, x: a.x, z: a.z })));
    return l[Math.floor(Math.random() * l.length)] ?? null;
  }

  /** Todos os bichos à vista. */
  all() { return [...this.kinds].flatMap(([kind, e]) => e.list.map(a => ({ kind, x: a.x, z: a.z }))); }
  /** Susto: quem está até `r` metros foge aos saltos para o outro lado. */
  startle(x: number, z: number, r: number) {
    for (const e of this.kinds.values()) for (const a of e.list) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > r) continue;
      const ang = d < 0.3 ? this.rnd() * Math.PI * 2 : Math.atan2(a.z - z, a.x - x) + (this.rnd() - 0.5), far = 2.5 + this.rnd() * 2.5;
      let tx = a.x + Math.cos(ang) * far, tz = a.z + Math.sin(ang) * far;
      if (Math.hypot(tx - a.hx, tz - a.hz) > a.r) { tx = 2 * a.hx - a.x; tz = 2 * a.hz - a.z; } // à beira do cercado, foge para dentro
      a.tx = tx; a.tz = tz; a.wait = 0; a.scare = 1.6;
    }
  }

  removeHerd(id: number) {
    for (const e of this.kinds.values()) e.list = e.list.filter(a => a.herd !== id);
  }

  /** Avança os bichos e atualiza as instâncias; scale = exagero de tamanho (o mesmo das pessoas). */
  sync(dt: number, scale: number) {
    dt = Math.min(dt, 0.25);
    this.time += dt;
    for (const [kind, e] of this.kinds) {
      let n = 0;
      for (const a of e.list) {
        let moving = false;
        if (a.wait > 0) a.wait -= dt;
        else {
          const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
          if (d < 0.25) {
            a.wait = PAUSE[kind] * (0.4 + this.rnd());
            const ang = this.rnd() * Math.PI * 2, rr = Math.sqrt(this.rnd()) * a.r;
            a.tx = a.hx + Math.cos(ang) * rr; a.tz = a.hz + Math.sin(ang) * rr;
          } else {
            const step = Math.min(d, SPEED[kind] * (a.scare ? 3 : 1) * dt * (0.6 + 0.4 * scale));
            a.x += dx / d * step; a.z += dz / d * step;
            // vira-se aos poucos para onde vai
            const want = Math.atan2(dx, dz);
            let dy = want - a.yaw;
            while (dy > Math.PI) dy -= Math.PI * 2;
            while (dy < -Math.PI) dy += Math.PI * 2;
            a.yaw += dy * Math.min(1, dt * 5);
            moving = true;
          }
        }
        const y = this.terrain.heightAt(a.x, a.z);
        if (a.scare) a.scare = Math.max(0, a.scare - dt);
        if (a.scare) walkMatrix(e.buf, n, a.x, y, a.z, a.yaw, scale, this.time * 16 + a.phase, 0.4, 0.12);
        else if (moving) walkMatrix(e.buf, n, a.x, y, a.z, a.yaw, scale, this.time * 10 + a.phase, HOP[kind] * 1.4, 0.07);
        else idleMatrix(e.buf, n, a.x, y, a.z, a.yaw, scale, this.time * 2.2 + a.phase);
        n++;
      }
      e.mesh.thinInstanceCount = n;
      e.mesh.thinInstanceBufferUpdated('matrix');
    }
  }
}
