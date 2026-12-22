import { Matrix, Mesh, Scene } from '@babylonjs/core';
import type { Look } from '../look';
import type { Terrain } from '../terrain';
import type { Settlement } from '../settlement';
import { kitRef } from '../models';

/**
 * Gente nas ruas das vilas: homens e mulheres a ir e vir pelas ruas e becos, com paragens
 * à conversa. Puramente decorativo. Cada pessoa tem a sua cor de roupa.
 */
const CLOTHES: [number, number, number][] = [
  [0.85, 0.2, 0.14], [0.18, 0.4, 0.85], [0.26, 0.62, 0.24], [0.97, 0.72, 0.18], [0.16, 0.15, 0.2],
  [0.58, 0.3, 0.62], [0.14, 0.58, 0.62], [1, 1, 1], [0.75, 0.16, 0.36], [0.9, 0.48, 0.16]
];
const MAX = 420;

interface Walker { line: { x: number; z: number }[]; seg: number; t: number; dir: number; speed: number; wait: number; woman: boolean; tint: number; phase: number; yaw: number }

export class TownLife {
  private kinds: { mesh: Mesh; buf: Float32Array; tint: Float32Array; n: number }[] = [];
  private walkers: Walker[] = [];
  private time = 0;
  private st = 99;
  private m = new Matrix(); private r = new Matrix();

  constructor(scene: Scene, private terrain: Terrain, look: Look, towns: Settlement[]) {
    const edif = kitRef.edif;
    if (!edif) return;
    for (const name of ['colono', 'mulher']) {
      const k = edif.index(name);
      if (k < 0) return;
      const mesh = edif.single(k, [1, 1, 1], scene, `vila_${name}`);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const buf = new Float32Array(16 * MAX), tint = new Float32Array(3 * MAX);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      mesh.thinInstanceSetBuffer('tint', tint, 3, false);
      mesh.thinInstanceCount = 0;
      look.addCaster(mesh);
      this.kinds.push({ mesh, buf, tint, n: 0 });
    }
    for (const tw of towns) {
      for (const line of tw.streets) {
        let len = 0;
        for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
        const n = Math.min(16, Math.round(len / 18));
        for (let k = 0; k < n && this.walkers.length < MAX; k++) {
          this.walkers.push({
            line, seg: Math.floor(this.rnd() * (line.length - 1)), t: this.rnd(), dir: this.rnd() < 0.5 ? 1 : -1,
            speed: 1.1 + this.rnd() * 0.6, wait: this.rnd() * 6, woman: this.rnd() < 0.5,
            tint: Math.floor(this.rnd() * CLOTHES.length), phase: this.rnd() * 10, yaw: 0
          });
        }
      }
    }
  }

  private rnd() { this.st = (Math.imul(this.st, 1664525) + 1013904223) >>> 0; return this.st / 4294967296; }

  sync(dt: number, scale: number) {
    if (!this.kinds.length) return;
    this.time += dt;
    for (const k of this.kinds) k.n = 0;
    for (const w of this.walkers) {
      let moving = false;
      if (w.wait > 0) w.wait -= dt;
      else {
        const a = w.line[w.seg], b = w.line[w.seg + 1];
        const L = Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
        w.t += (w.dir * w.speed * dt) / L;
        moving = true;
        if (w.t > 1 || w.t < 0) {
          w.seg += w.dir;
          if (w.seg < 0 || w.seg >= w.line.length - 1) { w.dir = -w.dir; w.seg = Math.max(0, Math.min(w.line.length - 2, w.seg)); }
          w.t = w.dir > 0 ? 0 : 1;
          if (this.rnd() < 0.18) w.wait = 2 + this.rnd() * 8; // para à conversa / à porta
        }
      }
      const a = w.line[w.seg], b = w.line[w.seg + 1];
      const x = a.x + (b.x - a.x) * w.t, z = a.z + (b.z - a.z) * w.t;
      const want = Math.atan2((b.x - a.x) * w.dir, (b.z - a.z) * w.dir);
      let dy = want - w.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      w.yaw += dy * Math.min(1, dt * 6);
      const y = this.terrain.heightAt(x, z) + 0.2 + (moving ? Math.abs(Math.sin(this.time * 8 + w.phase)) * 0.12 * scale : 0);
      const k = this.kinds[w.woman ? 1 : 0];
      if (k.n >= MAX) continue;
      Matrix.ScalingToRef(scale, scale, scale, this.m);
      Matrix.RotationYToRef(w.yaw + (moving ? 0 : Math.sin(this.time * 0.6 + w.phase) * 0.3), this.r);
      this.m.multiplyToRef(this.r, this.m);
      this.m.setTranslationFromFloats(x, y, z);
      this.m.copyToArray(k.buf, k.n * 16);
      k.tint.set(CLOTHES[w.tint], k.n * 3);
      k.n++;
    }
    for (const k of this.kinds) {
      k.mesh.thinInstanceCount = k.n;
      k.mesh.thinInstanceBufferUpdated('matrix');
      k.mesh.thinInstanceBufferUpdated('tint');
    }
  }
}
