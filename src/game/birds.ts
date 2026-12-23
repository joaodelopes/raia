import { Color3, Matrix, Mesh, Scene, StandardMaterial, Vector3, VertexData } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import { kitRef } from '../models';
import { seen } from '../season-look';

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

const WINGS: [number, number, number][] = [[1, 0.82, 0.2], [1, 0.55, 0.16], [0.98, 0.97, 0.9], [0.42, 0.66, 1], [0.95, 0.4, 0.55]];

/** Borboletas a esvoaçar perto de onde se olha, quando a câmara está baixa. */
export class Butterflies {
  private mesh: Mesh;
  private buf = new Float32Array(16 * 2 * 14);
  private list = Array.from({ length: 14 }, (_, i) => ({ x: 1e9, z: 0, a: i * 1.7, ph: i * 2.3 }));
  private time = 0;

  constructor(scene: Scene, private terrain: Terrain) {
    // Uma asa (dois lóbulos) presa ao eixo z; a outra é a mesma, espelhada.
    const m = new Mesh('borboletas', scene), vd = new VertexData();
    vd.positions = [0, 0, 0.12, 0.62, 0, 0.62, 0.8, 0, 0.2, 0.42, 0, 0, 0.6, 0, -0.42, 0.28, 0, -0.5, 0, 0, -0.14];
    vd.indices = [0, 1, 2, 0, 2, 3, 0, 3, 6, 3, 4, 5, 3, 5, 6];
    vd.normals = Array.from({ length: 21 }, (_, i) => (i % 3 === 1 ? 1 : 0));
    vd.applyToMesh(m);
    const mat = new StandardMaterial('borboleta', scene);
    mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.emissiveColor = new Color3(0.35, 0.35, 0.35);
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    m.thinInstanceSetBuffer('matrix', this.buf, 16, false);
    const cols = new Float32Array(this.list.length * 8);
    for (let i = 0; i < this.list.length * 2; i++) cols.set([...WINGS[(i >> 1) % WINGS.length], 1], i * 4);
    m.thinInstanceSetBuffer('color', cols, 4, true);
    m.setEnabled(false); // (com zero instâncias o material seria compilado sem a cor de cada uma)
    this.mesh = m;
  }

  sync(dt: number, target: Vector3, radius: number) {
    const on = radius < 170 && seen.w[0] + seen.w[1] > 0.4; // no frio não há borboletas
    if (this.mesh.isEnabled() !== on) this.mesh.setEnabled(on);
    if (!on) return;
    this.time += dt;
    const S = Math.max(0.55, radius / 120), t = this.time;
    this.list.forEach((b, i) => {
      if (Math.hypot(b.x - target.x, b.z - target.z) > radius * 0.9 + 25) {
        const a = Math.random() * 6.28, d = radius * (0.15 + Math.random() * 0.6);
        b.x = target.x + Math.cos(a) * d; b.z = target.z + Math.sin(a) * d;
      }
      // voo aos ziguezagues: o rumo muda sempre, com pequenos saltos em altura
      b.a += (Math.sin(t * 1.3 + b.ph) + Math.sin(t * 2.9 + b.ph * 1.7) * 0.8) * dt * 1.6;
      b.x += Math.sin(b.a) * 2.4 * dt; b.z += Math.cos(b.a) * 2.4 * dt;
      const y = this.terrain.heightAt(b.x, b.z) + 1.6 + Math.sin(t * 1.1 + b.ph) * 0.7 + Math.abs(Math.sin(t * 4 + b.ph)) * 0.4;
      const flap = 0.25 + Math.sin(t * 17 + b.ph * 3) * 0.95, c = Math.cos(b.a) * S, s = Math.sin(b.a) * S;
      for (const side of [1, -1]) {
        const o = (i * 2 + (side < 0 ? 1 : 0)) * 16, B = this.buf, fx = Math.cos(flap) * side, fy = Math.sin(flap) * S;
        B[o] = c * fx; B[o + 1] = fy; B[o + 2] = -s * fx; B[o + 3] = 0;
        B[o + 4] = 0; B[o + 5] = S; B[o + 6] = 0; B[o + 7] = 0;
        B[o + 8] = s; B[o + 9] = 0; B[o + 10] = c; B[o + 11] = 0;
        B[o + 12] = b.x; B[o + 13] = y; B[o + 14] = b.z; B[o + 15] = 1;
      }
    });
    this.mesh.thinInstanceBufferUpdated('matrix');
  }
}
