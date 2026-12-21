import { Color3, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { Terrain } from '../terrain';
import type { Look } from '../look';
import { tex } from '../textures';

/**
 * Socalcos: cada edifício (e cada horta ou curral) assenta num terreiro plano, à altura do ponto
 * mais alto da sua pegada, com um muro de pedra seca a segurar a terra do lado de baixo, como as
 * hortas em socalco à volta de Marvão. Assim nada fica enterrado na encosta: o cepo do lenhador,
 * a bigorna do ferreiro e quem lá trabalha ficam todos à vista e à mesma altura.
 * O chão do terreiro usa o material do terreno (mesmas texturas, mesma luz); o muro usa a pedra.
 */
export interface Pad { x: number; z: number; rot: number; hx: number; hz: number; rc: number; top: number; r: number; mesh?: Mesh }

/** Rampa (m) à volta do terreiro por onde as figuras sobem e descem. */
const RAMP = 1.4;

export class Pads {
  private list = new Set<Pad>();
  private wallMat: StandardMaterial;

  constructor(private scene: Scene, private terrain: Terrain, private look: Look) {
    const m = new StandardMaterial('socalco', scene);
    m.diffuseTexture = tex('pedra', scene);
    m.diffuseColor = new Color3(1.32, 1.18, 1.0); // granito quente, como os muros ao sol
    m.specularColor = Color3.Black();
    this.wallMat = m;
  }

  /** Altura do terreiro para um retângulo (centro x, z; rotação; meias-medidas locais), sem o construir. */
  topFor(x: number, z: number, rot: number, hx: number, hz: number): number {
    const c = Math.cos(rot), s = Math.sin(rot);
    let h = -Infinity;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
      const lx = -hx + (2 * hx * i) / 6, lz = -hz + (2 * hz * j) / 6;
      h = Math.max(h, this.terrain.heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
    }
    return h + 0.06;
  }

  add(x: number, z: number, rot: number, hx: number, hz: number): Pad {
    const pad: Pad = { x, z, rot, hx, hz, rc: Math.min(hx, hz) * 0.4, top: this.topFor(x, z, rot, hx, hz), r: Math.hypot(hx, hz) + RAMP + 0.5 };
    pad.mesh = this.build(pad);
    this.list.add(pad);
    return pad;
  }

  remove(p: Pad) { p.mesh?.dispose(); this.list.delete(p); }

  /** Altura do chão contando com os terreiros (com uma rampa curta à volta). */
  groundAt(x: number, z: number): number {
    const base = this.terrain.heightAt(x, z);
    let h = base;
    for (const p of this.list) {
      const dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz > p.r * p.r) continue;
      const d = this.sdf(p, dx, dz);
      if (d >= RAMP) continue;
      const k = d <= 0 ? 1 : 1 - d / RAMP;
      h = Math.max(h, base + (p.top - base) * k * k * (3 - 2 * k));
    }
    return h;
  }

  /** Distância (m) ao bordo do retângulo de cantos redondos; negativa por dentro. */
  private sdf(p: Pad, dx: number, dz: number): number {
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const qx = Math.abs(lx) - (p.hx - p.rc), qz = Math.abs(lz) - (p.hz - p.rc);
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - p.rc;
  }

  /** Contorno local (sentido anti-horário visto de cima), com pontos a cada ~1,5 m e a normal para fora. */
  private outline(p: Pad): { x: number; z: number; nx: number; nz: number }[] {
    const pts: { x: number; z: number; nx: number; nz: number }[] = [];
    const corners: [number, number, number][] = [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]];
    for (const [sx, sz, a0] of corners) {
      const cx = sx * (p.hx - p.rc), cz = sz * (p.hz - p.rc);
      for (let k = 0; k <= 4; k++) {
        const a = a0 + (k / 4) * (Math.PI / 2);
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

  private build(p: Pad): Mesh {
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const W = (lx: number, lz: number): [number, number] => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
    const ring = this.outline(p);
    const N = ring.length;

    // Chão do terreiro: anéis do centro para o bordo, com o material do terreno.
    const T = [0, 0.45, 0.8, 1];
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], spl: number[] = [], idx: number[] = [];
    for (const t of T) {
      for (const q of ring) {
        // o bordo recua um pouco para dentro do capeado do muro
        const k = t * (1 - 0.18 / Math.max(p.hx, p.hz));
        const [x, z] = W(q.x * k, q.z * k);
        pos.push(x, p.top, z); nor.push(0, 1, 0); uv.push(x / 9, z / 9);
        const tc = this.terrain.colorAt(x, z);
        col.push(tc[0], tc[1], tc[2], 1);
        // terra batida no meio do terreiro, erva para as bordas
        const sp = this.terrain.splatAt(x, z), dirt = 1 - t * t;
        spl.push(sp[0] * (1 - dirt) + 0.12 * dirt, sp[1] * (1 - dirt) + 0.62 * dirt, sp[2] * (1 - dirt) * 0.3, 0);
      }
    }
    for (let r = 0; r < T.length - 1; r++) for (let i = 0; i < N; i++) {
      const a = r * N + i, b = r * N + ((i + 1) % N), d = a + N, e = b + N;
      idx.push(a, d, b, b, d, e); // mesmo sentido que a malha do terreno (face para cima)
    }
    const top = new Mesh('terreiro', this.scene);
    const vd = new VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.colors = col; vd.indices = idx;
    vd.applyToMesh(top, false);
    top.setVerticesData('splat', spl, false, 4);
    top.material = this.terrain.mesh.material;
    top.isPickable = false;
    this.look.addReceiver(top);

    // Muro: capeado (pedras de cobertura um palmo acima do terreiro) e paramento inclinado até ao chão.
    const wp: number[] = [], wu: number[] = [], wc: number[] = [], wi: number[] = [];
    const LIP = 0.14, CAP = 0.26;
    let run = 0;
    const strips = 4; // vértices por ponto do contorno: dentro-baixo, dentro-cima, fora-cima, pé
    for (let i = 0; i <= N; i++) {
      const q = ring[i % N], prev = ring[(i + N - 1) % N];
      if (i > 0) run += Math.hypot(q.x - prev.x, q.z - prev.z);
      const nx = q.nx * c + q.nz * s, nz = -q.nx * s + q.nz * c;
      const [ox, oz] = W(q.x, q.z);
      const ix = ox - nx * CAP, iz = oz - nz * CAP;
      const foot = this.terrain.heightAt(ox + nx * 0.4, oz + nz * 0.4);
      const hgt = Math.max(0, p.top - foot);
      const bx = ox + nx * (0.05 + hgt * 0.26), bz = oz + nz * (0.05 + hgt * 0.26);
      const by = Math.min(p.top - 0.05, this.terrain.heightAt(bx, bz) - 0.5);
      const u = run / 2.2;
      wp.push(ix, p.top - 0.05, iz, ix, p.top + LIP, iz, ox + nx * 0.05, p.top + LIP, oz + nz * 0.05, bx, by, bz);
      wu.push(u, 0, u, LIP / 2.2, u, (LIP + CAP) / 2.2, u, (LIP + CAP + p.top - by) / 2.2);
      // capeado mais claro; o pé do muro escurece junto à terra
      const shade = (k: number) => [1.08 * k, 1.04 * k, 0.98 * k, 1];
      wc.push(...shade(1.02), ...shade(1.12), ...shade(1.05), ...shade(0.62));
    }
    for (let i = 0; i < N; i++) {
      const a = i * strips, b = (i + 1) * strips;
      for (let k = 0; k < strips - 1; k++) wi.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
    }
    const wn: number[] = [];
    VertexData.ComputeNormals(wp, wi, wn);
    const wall = new Mesh('muro_socalco', this.scene);
    const wd = new VertexData();
    wd.positions = wp; wd.indices = wi; wd.normals = wn; wd.uvs = wu; wd.colors = wc;
    wd.applyToMesh(wall, false);
    wall.material = this.wallMat;
    wall.isPickable = false;
    wall.parent = top;
    this.look.addCaster(wall); this.look.addReceiver(wall);
    top.freezeWorldMatrix(); wall.freezeWorldMatrix();
    return top;
  }
}
