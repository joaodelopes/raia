import { Mesh, VertexData, Scene, StandardMaterial, Color3 } from '@babylonjs/core';
import { fbm } from './noise';

export interface TerrainMeta {
  n: number; widthM: number; depthM: number; minH: number; maxH: number;
  lat0: number; lat1: number; lon0: number; lon1: number; source: string;
}

/** Relevo real (Copernicus DEM 30 m) com amostragem bilinear em coordenadas do mundo (metros). */
export class Terrain {
  readonly meta: TerrainMeta;
  readonly heights: Float32Array;
  mesh!: Mesh;
  /** true = sombreado cozido nas cores (sem luzes); false = iluminado em tempo real com sombras. */
  baked = false;

  constructor(meta: TerrainMeta, heights: Float32Array) {
    this.meta = meta;
    this.heights = heights;
  }

  static async load(base: string): Promise<Terrain> {
    const [meta, buf] = await Promise.all([
      fetch(`${base}data/terrain.json`).then(r => r.json()),
      fetch(`${base}data/terrain.f32`).then(r => r.arrayBuffer())
    ]);
    return new Terrain(meta, new Float32Array(buf));
  }

  /** Reduz a resolução (step 2 = 256²) para que o terreno desenhado e heightAt coincidam. */
  decimate(step: number): Terrain {
    if (step <= 1) return this;
    const n = this.meta.n, m = Math.floor((n - 1) / step) + 1;
    const h = new Float32Array(m * m);
    const k = (n - 1) / (m - 1);
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      // Amostragem bilinear na posição exata, para a malha reduzida cobrir o mesmo espaço.
      const fr = r * k, fc = c * k, r0 = Math.min(n - 2, Math.floor(fr)), c0 = Math.min(n - 2, Math.floor(fc));
      const tr = fr - r0, tc = fc - c0, H = this.heights;
      h[r * m + c] = (H[r0 * n + c0] * (1 - tc) + H[r0 * n + c0 + 1] * tc) * (1 - tr) + (H[(r0 + 1) * n + c0] * (1 - tc) + H[(r0 + 1) * n + c0 + 1] * tc) * tr;
    }
    return new Terrain({ ...this.meta, n: m }, h);
  }

  /** Converte latitude/longitude para coordenadas do mundo (x = este, z = norte). */
  lonLatToWorld(lon: number, lat: number): { x: number; z: number } {
    const m = this.meta;
    const u = (lon - m.lon0) / (m.lon1 - m.lon0);
    const v = (lat - m.lat0) / (m.lat1 - m.lat0);
    return { x: (u - 0.5) * m.widthM, z: (v - 0.5) * m.depthM };
  }

  private raw(col: number, row: number): number {
    const n = this.meta.n;
    col = Math.max(0, Math.min(n - 1, col));
    row = Math.max(0, Math.min(n - 1, row));
    return this.heights[row * n + col] - this.meta.minH;
  }

  /** Altura do terreno (m acima do ponto mais baixo do mapa) em x,z. */
  heightAt(x: number, z: number): number {
    const m = this.meta, n = m.n;
    const fc = (x / m.widthM + 0.5) * (n - 1);
    const fr = (0.5 - z / m.depthM) * (n - 1);
    const c = Math.floor(fc), r = Math.floor(fr);
    const tx = fc - c, tz = fr - r;
    const a = this.raw(c, r), b = this.raw(c + 1, r);
    const d = this.raw(c, r + 1), e = this.raw(c + 1, r + 1);
    return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + e * tx) * tz;
  }

  /** Declive aproximado (0 = plano, 1 = 45°). */
  slopeAt(x: number, z: number): number {
    const s = 15;
    const dx = this.heightAt(x + s, z) - this.heightAt(x - s, z);
    const dz = this.heightAt(x, z + s) - this.heightAt(x, z - s);
    return Math.hypot(dx, dz) / (2 * s);
  }

  get xMin() { return -this.meta.widthM / 2; }
  get xMax() { return this.meta.widthM / 2; }
  get zMin() { return -this.meta.depthM / 2; }
  get zMax() { return this.meta.depthM / 2; }

  /** Cria a malha. step = 1 (512²) em qualidade alta, 2 (256²) em aparelhos fracos. */
  build(scene: Scene): Mesh {
    const m = this.meta;
    const n = m.n, step = 1;
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 4);
    const sun = normalize([-0.5, 0.75, 0.45]);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const x = (c / (n - 1) - 0.5) * m.widthM;
        const z = (0.5 - r / (n - 1)) * m.depthM;
        const h = this.raw(c * step, r * step);
        positions[i * 3] = x; positions[i * 3 + 1] = h; positions[i * 3 + 2] = z;

        // Cor do solo: pastagem de inverno, terra vermelha, xisto/quartzito nas encostas íngremes.
        const slope = this.slopeAt(x, z);
        const hn = h / (m.maxH - m.minH);
        const nz = fbm(x / 400, z / 400, 4, 3);
        const nz2 = fbm(x / 60, z / 60, 3, 9);
        // Paleta viva de primavera: verde de pastagem, manchas de erva seca dourada, terra vermelha e rocha.
        let col = mix([0.36, 0.56, 0.17], [0.52, 0.6, 0.22], nz);               // pastagem
        col = mix(col, [0.74, 0.66, 0.3], smoothstep(0.58, 0.78, fbm(x / 260, z / 260, 3, 5)) * 0.7); // erva seca
        col = mix(col, [0.64, 0.4, 0.24], smoothstep(0.6, 0.82, nz2) * 0.55);  // terra vermelha
        col = mix(col, [0.27, 0.46, 0.16], smoothstep(0.55, 0.85, hn) * 0.6);  // serra mais verde
        const rock = mix([0.5, 0.48, 0.45], [0.68, 0.64, 0.58], fbm(x / 35, z / 35, 3, 11)); // quartzito claro e escuro
        col = mix(col, rock, smoothstep(0.38, 0.75, slope) * (0.6 + 0.4 * nz2));            // rocha com manchas de erva
        // Sombreado de relevo "cozido" nas cores (barato em telemóvel).
        const e = 20;
        const nx = this.heightAt(x - e, z) - this.heightAt(x + e, z);
        const nzv = this.heightAt(x, z - e) - this.heightAt(x, z + e);
        const nrm = normalize([nx, 2 * e, nzv]);
        const lit = this.baked ? 0.55 + 0.6 * Math.max(0, dot(nrm, sun)) : 1;
        colors[i * 4] = col[0] * lit; colors[i * 4 + 1] = col[1] * lit; colors[i * 4 + 2] = col[2] * lit; colors[i * 4 + 3] = 1;
      }
    }
    const indices = new Uint32Array((n - 1) * (n - 1) * 6);
    let k = 0;
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const a = r * n + c, b = a + 1, d = a + n, e = d + 1;
        indices[k++] = a; indices[k++] = d; indices[k++] = b;
        indices[k++] = b; indices[k++] = d; indices[k++] = e;
      }
    }
    // Coordenadas de textura no mundo: um ladrilho de pormenor a cada 9 m.
    const uvs = new Float32Array(n * n * 2);
    for (let i = 0; i < n * n; i++) { uvs[i * 2] = positions[i * 3] / 9; uvs[i * 2 + 1] = positions[i * 3 + 2] / 9; }
    const vd = new VertexData();
    vd.positions = positions; vd.indices = indices; vd.colors = colors; vd.uvs = uvs;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    vd.normals = normals;
    const mesh = new Mesh('terrain', scene);
    vd.applyToMesh(mesh, false);
    const mat = new StandardMaterial('terrainMat', scene);
    mat.specularColor = Color3.Black();
    mat.diffuseColor = Color3.White();
    mesh.material = mat;
    mesh.isPickable = true;
    mesh.freezeWorldMatrix();
    this.mesh = mesh;
    return mesh;
  }
}

export function mix(a: number[], b: number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function smoothstep(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function dot(a: number[], b: number[]) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function normalize(v: number[]) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
