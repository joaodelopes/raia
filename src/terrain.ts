import { loadBinary } from './assets';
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
  /** Distância à água mais próxima (rios), se houver. */
  water?: { distToWater(x: number, z: number): number };

  constructor(meta: TerrainMeta, heights: Float32Array) {
    this.meta = meta;
    this.heights = heights;
  }

  static async load(base: string): Promise<Terrain> {
    const [meta, buf] = await Promise.all([
      fetch(`${base}data/terrain.json`).then(r => r.json()),
      loadBinary(`${base}data/terrain.f32`)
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
    // Pelos dois triângulos com que a malha é desenhada (diagonal b-d), para nada flutuar nem enterrar.
    return tx + tz <= 1 ? a + (b - a) * tx + (d - a) * tz : e + (d - e) * (1 - tx) + (b - e) * (1 - tz);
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
  private splat?: Float32Array;
  private colors?: Float32Array;
  private grid = 0;

  /** Pinta o chão à volta de (x, z): pesos [erva seca, terra, rocha], com orla suave. */
  paint(x: number, z: number, r: number, w: [number, number, number]) {
    if (!this.splat || !this.mesh) return;
    const n = this.grid, m = this.meta;
    const c0 = Math.max(0, Math.floor(((x - r) / m.widthM + 0.5) * (n - 1)));
    const c1 = Math.min(n - 1, Math.ceil(((x + r) / m.widthM + 0.5) * (n - 1)));
    const r0 = Math.max(0, Math.floor((0.5 - (z + r) / m.depthM) * (n - 1)));
    const r1 = Math.min(n - 1, Math.ceil((0.5 - (z - r) / m.depthM) * (n - 1)));
    const cell = m.widthM / (n - 1);
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const vx = (col / (n - 1) - 0.5) * m.widthM, vz = (0.5 - row / (n - 1)) * m.depthM;
      const d = Math.hypot(vx - x, vz - z);
      const k = 1 - smoothstep(r * 0.6, r + cell * 0.5, d);
      if (k <= 0) continue;
      const i = (row * n + col) * 4;
      for (let j = 0; j < 3; j++) this.splat[i + j] += (w[j] - this.splat[i + j]) * k;
    }
    this.mesh.updateVerticesData('splat', this.splat);
  }

  /** Pesos do solo no vértice mais próximo: [erva seca, terra, rocha]. */
  splatAt(x: number, z: number): [number, number, number] {
    if (!this.splat) return [0, 0, 0];
    const n = this.grid, m = this.meta;
    const c = Math.max(0, Math.min(n - 1, Math.round((x / m.widthM + 0.5) * (n - 1))));
    const r = Math.max(0, Math.min(n - 1, Math.round((0.5 - z / m.depthM) * (n - 1))));
    const i = (r * n + c) * 4;
    return [this.splat[i], this.splat[i + 1], this.splat[i + 2]];
  }

  /** Tinta de grande escala do chão (cor do vértice mais próximo). */
  colorAt(x: number, z: number): [number, number, number] {
    if (!this.colors) return [1, 1, 1];
    const n = this.grid, m = this.meta;
    const c = Math.max(0, Math.min(n - 1, Math.round((x / m.widthM + 0.5) * (n - 1))));
    const r = Math.max(0, Math.min(n - 1, Math.round((0.5 - z / m.depthM) * (n - 1))));
    const i = (r * n + c) * 4;
    return [this.colors[i], this.colors[i + 1], this.colors[i + 2]];
  }

  /** Pinta o interior de um polígono (com uma orla de uma célula). */
  paintPolygon(poly: { x: number; z: number }[], w: [number, number, number]) {
    if (!this.splat || !this.mesh) return;
    const n = this.grid, m = this.meta, cell = m.widthM / (n - 1);
    const xs = poly.map(p => p.x), zs = poly.map(p => p.z);
    const x0 = Math.min(...xs) - cell, x1 = Math.max(...xs) + cell, z0 = Math.min(...zs) - cell, z1 = Math.max(...zs) + cell;
    const inside = (x: number, z: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
      }
      return c;
    };
    const edgeDist = (x: number, z: number) => {
      let d = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
      }
      return d;
    };
    const c0 = Math.max(0, Math.floor((x0 / m.widthM + 0.5) * (n - 1))), c1 = Math.min(n - 1, Math.ceil((x1 / m.widthM + 0.5) * (n - 1)));
    const r0 = Math.max(0, Math.floor((0.5 - z1 / m.depthM) * (n - 1))), r1 = Math.min(n - 1, Math.ceil((0.5 - z0 / m.depthM) * (n - 1)));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const vx = (col / (n - 1) - 0.5) * m.widthM, vz = (0.5 - row / (n - 1)) * m.depthM;
      const k = inside(vx, vz) ? 1 : Math.max(0, 1 - edgeDist(vx, vz) / cell) * 0.6;
      if (k <= 0) continue;
      const i = (row * n + col) * 4;
      for (let j = 0; j < 3; j++) this.splat[i + j] += (w[j] - this.splat[i + j]) * k;
    }
    this.mesh.updateVerticesData('splat', this.splat);
  }

  build(scene: Scene): Mesh {
    const m = this.meta;
    const n = m.n, step = 1;
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 4);
    const splat = new Float32Array(n * n * 4);
    const sun = normalize([-0.5, 0.75, 0.45]);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const x = (c / (n - 1) - 0.5) * m.widthM;
        const z = (0.5 - r / (n - 1)) * m.depthM;
        const h = this.raw(c * step, r * step);
        positions[i * 3] = x; positions[i * 3 + 1] = h; positions[i * 3 + 2] = z;

        // Pesos das texturas do solo: erva verde (resto), erva seca, terra vermelha e rocha nas encostas.
        const slope = this.slopeAt(x, z);
        const hn = (h - m.minH) / (m.maxH - m.minH);
        const nz = fbm(x / 400, z / 400, 4, 3);
        const nz2 = fbm(x / 60, z / 60, 3, 9);
        const dry = Math.min(1, smoothstep(0.6, 0.8, fbm(x / 260, z / 260, 3, 5)) * 0.75 + smoothstep(0.62, 0.86, fbm(x / 90, z / 90, 3, 21)) * 0.3) * (1 - 0.6 * smoothstep(0.55, 0.85, hn));
        const dirt = smoothstep(0.62, 0.84, nz2) * 0.6;
        const rock = smoothstep(0.36, 0.72, slope) * (0.65 + 0.35 * nz2);
        // Junto aos rios: erva mais verde e uma margem de terra/areia.
        const dw = this.water ? this.water.distToWater(x, z) : 1e9;
        const wet = 1 - smoothstep(4, 40, dw);
        const bank = 1 - smoothstep(-6, 14, dw);
        const dryW = dry * (1 - wet), dirtW = Math.max(dirt * (1 - wet * 0.5), bank * 0.75);
        splat[i * 4] = dryW * (1 - rock); splat[i * 4 + 1] = dirtW * (1 - rock * (1 - bank)); splat[i * 4 + 2] = rock * (1 - bank); splat[i * 4 + 3] = 0;
        // Tinta de grande escala: pastos mais viçosos e outros mais pálidos; serra mais verde.
        let col = mix([0.9, 1.0, 0.88], [1.1, 1.02, 0.9], nz);
        // Relevo pintado: nos vales e covas a erva é funda e fresca (verde-azulado), nas lombas
        // e cabeços queima-se ao sol (verde-amarelo). Curvatura em duas escalas (~60 m e ~180 m).
        const cv = (dd: number) => (this.raw(Math.min(n - 1, c + dd), r) + this.raw(Math.max(0, c - dd), r)
          + this.raw(c, Math.min(n - 1, r + dd)) + this.raw(c, Math.max(0, r - dd)) - 4 * h) / (dd * dd);
        const curv = cv(2) * 0.6 + cv(6) * 3.0;                      // > 0 côncavo (vale), < 0 convexo (lomba)
        const hollow = smoothstep(0.15, 1.6, curv), crest = smoothstep(0.15, 1.6, -curv);
        col = mix(col, [0.74, 0.98, 0.8], hollow * 0.75);
        col = mix(col, [1.16, 1.06, 0.78], crest * 0.6);
        col = mix(col, [0.86, 1.04, 0.86], smoothstep(0.55, 0.85, hn) * 0.6);
        col = mix(col, [0.84, 1.06, 0.84], wet * 0.7);
        colors[i * 4] = col[0]; colors[i * 4 + 1] = col[1]; colors[i * 4 + 2] = col[2]; colors[i * 4 + 3] = 1;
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
    mesh.setVerticesData('splat', splat, true, 4);
    this.splat = splat; this.colors = colors; this.grid = n;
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
