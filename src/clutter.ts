import { Mesh, Scene, Vector3, Matrix, Quaternion, StandardMaterial, Color3 } from '@babylonjs/core';
import { Builder, v, RGB } from './builder';
import type { Terrain } from './terrain';
import { hash2 } from './noise';
import { SwayPlugin } from './models';
import { blend, onSeason } from './season-look';

/**
 * Tufos de erva e flores do campo à volta da câmara (só ao perto e em qualidade alta).
 * São refeitos quando o centro da vista se desloca; a posição de cada tufo é fixa (hash),
 * por isso não "saltam" quando a câmara se move.
 */
export class GroundClutter {
  private tuft: Mesh; private flower: Mesh;
  private cx = Infinity; private cz = Infinity;
  private max = 9000;
  private tBuf = new Float32Array(this.max * 16); private fBuf = new Float32Array(this.max * 16);
  private tCol = new Float32Array(this.max * 4); private fCol = new Float32Array(this.max * 4);

  constructor(scene: Scene, private terrain: Terrain, private blocked: (x: number, z: number) => boolean) {
    this.tuft = tuftModel(scene); this.flower = flowerModel(scene);
    for (const m of [this.tuft, this.flower]) {
      // a erva e as flores abanam ao vento (pontas mais que a base)
      // (material próprio de cor por vértice: o do Builder é partilhado por todos os modelos feitos em código)
      const mt = new StandardMaterial(`${m.name}_vento`, scene);
      mt.specularColor = new Color3(0.04, 0.04, 0.04); mt.diffuseColor = Color3.White(); mt.backFaceCulling = false;
      new SwayPlugin(mt, 0.32, 0.0);
      m.material = mt;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
    }
    this.tuft.thinInstanceSetBuffer('matrix', this.tBuf, 16, false);
    this.tuft.thinInstanceSetBuffer('color', this.tCol, 4, false);
    this.flower.thinInstanceSetBuffer('matrix', this.fBuf, 16, false);
    this.flower.thinInstanceSetBuffer('color', this.fCol, 4, false);
    this.tuft.thinInstanceCount = 0; this.flower.thinInstanceCount = 0;
    // Erva verde na primavera, palha no verão, parda no outono e pálida com a geada; as flores murcham e somem-se no chão.
    const grass = this.tuft.material as StandardMaterial;
    onSeason(() => {
      grass.diffuseColor = new Color3(blend([1, 1.5, 1.2, 1.22]), blend([1, 0.92, 0.68, 0.88]), blend([1, 1.1, 0.8, 1.9]));
      this.tuft.position.y = -blend([0, 0, 0.1, 0.22]);
      this.flower.position.y = -blend([0, 0.25, 0.75, 0.85]);
    });
  }

  /** Volta a semear a erva (abriu-se um caminho ou um terreiro). */
  refresh() { this.cx = Infinity; }

  update(target: Vector3, radius: number) {
    const show = radius < 260;
    this.tuft.setEnabled(show); this.flower.setEnabled(show);
    if (!show) return;
    if (Math.hypot(target.x - this.cx, target.z - this.cz) < 25) return;
    this.cx = target.x; this.cz = target.z;
    const R = 150, step = 2.6;
    let nt = 0, nf = 0;
    const m = new Matrix(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
    const x0 = Math.floor((target.x - R) / step), x1 = Math.ceil((target.x + R) / step);
    const z0 = Math.floor((target.z - R) / step), z1 = Math.ceil((target.z + R) / step);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const h = hash2(i, j, 91);
      if (h < 0.3) continue;
      const x = (i + hash2(i, j, 92)) * step, z = (j + hash2(i, j, 93)) * step;
      if ((x - target.x) ** 2 + (z - target.z) ** 2 > R * R) continue;
      const [dry, dirt, rock] = this.terrain.splatAt(x, z);
      if (dirt + rock > 0.45 || this.terrain.slopeAt(x, z) > 0.55 || this.blocked(x, z) || this.terrain.works?.inside(x, z)) continue;
      const y = this.terrain.heightAt(x, z) - 0.05;
      const k = 0.7 + hash2(i, j, 94) * 0.7;
      Quaternion.RotationYawPitchRollToRef(hash2(i, j, 95) * 6.28, 0, 0, q);
      p.set(x, y, z);
      if (h > 0.93 && nf < this.max) {
        s.set(k, k, k); Matrix.ComposeToRef(s, q, p, m); m.copyToArray(this.fBuf, nf * 16);
        const c = FLOWERS[Math.floor(hash2(i, j, 96) * FLOWERS.length)];
        this.fCol.set([c[0], c[1], c[2], 1], nf * 4); nf++;
      } else if (nt < this.max) {
        s.set(k * 1.2, k, k * 1.2); Matrix.ComposeToRef(s, q, p, m); m.copyToArray(this.tBuf, nt * 16);
        // Erva mais amarela onde o solo é de erva seca.
        const g = 0.85 + hash2(i, j, 97) * 0.3;
        this.tCol.set([g * (1 + dry * 0.9), g * (1 + dry * 0.2), g * (1 - dry * 0.3), 1], nt * 4); nt++;
      }
    }
    this.tuft.thinInstanceCount = nt; this.flower.thinInstanceCount = nf;
    this.tuft.thinInstanceBufferUpdated('matrix'); this.tuft.thinInstanceBufferUpdated('color');
    this.flower.thinInstanceBufferUpdated('matrix'); this.flower.thinInstanceBufferUpdated('color');
    this.tuft.thinInstanceRefreshBoundingInfo(false); this.flower.thinInstanceRefreshBoundingInfo(false);
  }
}

const FLOWERS: RGB[] = [[1, 1, 1], [1.05, 0.85, 0.2], [0.75, 0.5, 0.85], [1, 0.95, 0.9], [0.95, 0.3, 0.2]];

/** Tufo: sete lâminas finas abertas em leque, escuras na base e claras na ponta. */
function tuftModel(scene: Scene): Mesh {
  const b = new Builder();
  const id = Matrix.Identity();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + k * 0.4, r = 0.18 + (k % 3) * 0.06, hgt = 0.55 + (k % 4) * 0.12;
    const ca = Math.cos(a), sa = Math.sin(a);
    const tip = v(ca * (r + 0.25), hgt, sa * (r + 0.25));
    const l = v(ca * r - sa * 0.13, 0, sa * r + ca * 0.13), rr = v(ca * r + sa * 0.13, 0, sa * r - ca * 0.13);
    const out = new Vector3(-sa, 0.3, ca);
    b.poly([l, rr, tip], out, [0.3, 0.5, 0.13], id);
  }
  const m = b.build('tufo', scene);
  // Pontas mais claras: gradiente pela altura do vértice.
  const pos = m.getVerticesData('position')!, col = m.getVerticesData('color')!;
  for (let i = 0; i < pos.length / 3; i++) {
    const t = Math.min(1, pos[i * 3 + 1] / 0.7);
    col[i * 4] = 0.26 + 0.34 * t; col[i * 4 + 1] = 0.42 + 0.38 * t; col[i * 4 + 2] = 0.1 + 0.16 * t;
  }
  m.setVerticesData('color', col);
  return m;
}

/** Flor do campo: caule e corola (a cor vem por instância). */
function flowerModel(scene: Scene): Mesh {
  const b = new Builder();
  b.box(v(0, 0.25, 0), v(0.05, 0.5, 0.05), [0.25, 0.45, 0.12]);
  b.blob(v(0, 0.52, 0), v(0.55, 0.16, 0.55), [1, 1, 1], 0, 0);
  b.blob(v(0, 0.58, 0), v(0.2, 0.1, 0.2), [1, 0.85, 0.2], 0, 0);
  return b.build('flor', scene);
}
