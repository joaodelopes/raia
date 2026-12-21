import { Matrix, Mesh, Scene, Vector3 } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import { kitRef } from '../models';

/**
 * Cegonhas a planar em térmicas por cima das vilas e do campo: voltas largas, inclinadas para dentro,
 * a subir e descer devagar. Decorativo.
 */
interface Stork { cx: number; cz: number; r: number; h: number; w: number; a: number; phase: number }

export class Birds {
  private mesh?: Mesh;
  private buf = new Float32Array(16 * 32);
  private storks: Stork[] = [];
  private time = 0;
  private m = new Matrix(); private t = new Matrix();

  constructor(scene: Scene, private terrain: Terrain, centres: Vector3[]) {
    const edif = kitRef.edif, k = edif?.index('cegonha_voo') ?? -1;
    if (!edif || k < 0) return;
    this.mesh = edif.single(k, [1, 1, 1], scene, 'cegonhas');
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.thinInstanceSetBuffer('matrix', this.buf, 16, false);
    let st = 4242;
    const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
    centres.forEach((c, i) => {
      // uma térmica sobre a vila e outra ao lado, com 2 a 4 cegonhas cada
      for (const [ox, oz] of [[0, 0], [260 * Math.cos(i * 2.1 + 1), 260 * Math.sin(i * 2.1 + 1)]]) {
        const n = 2 + Math.floor(rnd() * 3);
        for (let j = 0; j < n && this.storks.length < 32; j++) {
          this.storks.push({ cx: c.x + ox, cz: c.z + oz, r: 35 + rnd() * 55, h: 55 + rnd() * 70, w: (rnd() < 0.5 ? 1 : -1) * (0.09 + rnd() * 0.06), a: rnd() * 6.28, phase: rnd() * 10 });
        }
      }
    });
  }

  sync(dt: number, zoom = 1) {
    if (!this.mesh) return;
    this.time += dt;
    let n = 0;
    for (const s of this.storks) {
      s.a += s.w * dt;
      const x = s.cx + Math.cos(s.a) * s.r, z = s.cz + Math.sin(s.a) * s.r;
      const y = this.terrain.heightAt(s.cx, s.cz) + s.h + Math.sin(this.time * 0.2 + s.phase) * 8;
      // rumo tangente à volta; inclinação para dentro da curva
      const yaw = Math.atan2(-Math.sin(s.a) * Math.sign(s.w), Math.cos(s.a) * Math.sign(s.w));
      const bank = -0.35 * Math.sign(s.w);
      const S = 2.0 * zoom; // maiores ao longe, para se verem a planar
      Matrix.RotationYawPitchRollToRef(yaw, 0, bank, this.t);
      Matrix.ScalingToRef(S, S, S, this.m);
      this.m.multiplyToRef(this.t, this.m);
      this.m.setTranslationFromFloats(x, y, z);
      this.m.copyToArray(this.buf, n++ * 16);
    }
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated('matrix');
  }
}
