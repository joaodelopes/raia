import { BoundingInfo, Color3, Matrix, Mesh, Quaternion, RawTexture, Scene, StandardMaterial, Texture, Vector3, VertexData } from '@babylonjs/core';
import type { Terrain } from './terrain';
import { fbm, hash2 } from './noise';
import { zone } from './poly';
import { boundsOf, stamp } from './stamp';
import { tex, texQuality } from './textures';
import { SHADOW_ONLY } from './look';

/**
 * Campos em mosaico, como à volta de Marvão e de Castelo de Vide: parcelas irregulares (Voronoi
 * com pontos numa grelha, ~95 m) de seara, lavrado, pousio florido, pasto e vinha, separadas por
 * muros de pedra seca. A tabela das parcelas vai para o terreno numa textura pequena (uma célula por
 * texel: desvio do ponto, tipo e orientação dos regos), e o terreno pinta cada parcela com os seus
 * regos; os muros são instâncias ao longo das fronteiras, calculadas aqui com os mesmos pontos.
 */
export const enum FieldType { None = 0, Pasto = 1, Seara = 2, Lavrado = 3, Pousio = 4, Vinha = 5 }

/**
 * Deformação suave do plano antes do Voronoi, para as parcelas não parecerem favos: as fronteiras
 * ondulam. O terreno (GLSL) usa exatamente a mesma fórmula; os muros desfazem-na (unwarp).
 */
export function warp(x: number, z: number): [number, number] {
  return [x + 9 * Math.sin(z / 41 + 1.3) + 3.2 * Math.sin(x / 13 + z / 17), z + 9 * Math.sin(x / 37 + 0.7) + 3.2 * Math.sin(z / 11 - x / 15)];
}
function unwarp(qx: number, qz: number): [number, number] {
  let x = qx, z = qz;
  // (a conta de `warp` por extenso: são centenas de milhares de vezes a abrir o jogo)
  for (let k = 0; k < 8; k++) {
    const wx = x + 9 * Math.sin(z / 41 + 1.3) + 3.2 * Math.sin(x / 13 + z / 17), wz = z + 9 * Math.sin(x / 37 + 0.7) + 3.2 * Math.sin(z / 11 - x / 15);
    x += qx - wx; z += qz - wz;
  }
  return [x, z];
}

/** Tipos onde não crescem árvores (cultivados). */
const NO_TREES = new Set([FieldType.Seara, FieldType.Lavrado, FieldType.Vinha]);

export interface FieldOptions {
  towns: { x: number; z: number }[][];
  water?: { distToWater(x: number, z: number): number };
}

export class Fields {
  readonly C = 78;
  readonly nx: number; readonly nz: number;
  private x0: number; private z0: number;
  /** Por célula: desvio x, desvio z (0..255), tipo*16 + tom, ângulo (0..255 = 0..π). */
  readonly data: Uint8Array;

  /** À volta das vilas não há lavouras. */
  private close: ((x: number, z: number) => boolean)[];

  constructor(private terrain: Terrain, private opt: FieldOptions) {
    const t = terrain;
    this.close = opt.towns.map(w => zone(w, 70));
    this.x0 = t.xMin; this.z0 = t.zMin;
    this.nx = Math.ceil(t.meta.widthM / this.C) + 1;
    this.nz = Math.ceil(t.meta.depthM / this.C) + 1;
    this.data = new Uint8Array(this.nx * this.nz * 4);
    const range = t.meta.maxH - t.meta.minH;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const k = (j * this.nx + i) * 4;
      const jx = Math.floor(hash2(i, j, 301) * 256) & 255, jz = Math.floor(hash2(i, j, 302) * 256) & 255;
      this.data[k] = jx; this.data[k + 1] = jz;
      const [px, pz] = this.point(i, j);
      const type = this.pickType(px, pz, range, i, j);
      const tone = Math.floor(hash2(i, j, 304) * 16) & 15;
      this.data[k + 2] = type * 16 + tone;
      this.data[k + 3] = Math.floor(hash2(i, j, 305) * 256) & 255;
    }
  }

  /** Ponto da célula (i, j) no mundo, com o desvio guardado (o terreno usa exatamente o mesmo). */
  point(i: number, j: number): [number, number] {
    const k = (j * this.nx + i) * 4, C = this.C;
    return [this.x0 + (i + 0.15 + 0.7 * (this.data[k] / 255)) * C, this.z0 + (j + 0.15 + 0.7 * (this.data[k + 1] / 255)) * C];
  }

  private pickType(px: number, pz: number, range: number, i: number, j: number): FieldType {
    const t = this.terrain;
    if (px < t.xMin + 150 || px > t.xMax - 150 || pz < t.zMin + 150 || pz > t.zMax - 150) return FieldType.None;
    let slope = 0;
    for (const [dx, dz] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) slope = Math.max(slope, t.slopeAt(px + dx, pz + dz));
    const hn = t.heightAt(px, pz) / range;
    if (slope > 0.3 || hn > 0.66) return FieldType.None;
    if (this.close.some(w => w(px, pz))) return FieldType.None;
    if (this.opt.water && this.opt.water.distToWater(px, pz) < 30) return FieldType.Pasto;
    const cover = fbm(px / 700, pz / 700, 4, 21); // a mesma mancha de montado da vegetação
    const r = hash2(i, j, 303);
    if (cover >= 0.5) return r < 0.55 ? FieldType.Pasto : FieldType.None; // montado: pasto debaixo das árvores
    if (slope > 0.22) return r < 0.6 ? FieldType.Pasto : FieldType.Pousio;
    if (r < 0.17) return FieldType.Seara;
    if (r < 0.27) return FieldType.Lavrado;
    if (r < 0.5) return FieldType.Pousio;
    if (r < 0.92) return FieldType.Pasto;
    return FieldType.Vinha;
  }

  /** Parcela onde fica (x, z). */
  cellAt(px: number, pz: number): { i: number; j: number; type: FieldType } {
    const [x, z] = warp(px, pz);
    const gi = Math.floor((x - this.x0) / this.C), gj = Math.floor((z - this.z0) / this.C);
    let best = Infinity, bi = gi, bj = gj;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = gi + di, j = gj + dj;
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
      const [px, pz] = this.point(i, j);
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; bi = i; bj = j; }
    }
    const k = (bj * this.nx + bi) * 4;
    return { i: bi, j: bj, type: (this.data[k + 2] >> 4) as FieldType };
  }

  /** As árvores e a erva alta não nascem nas searas, lavrados e vinhas. */
  cultivated(x: number, z: number) { return NO_TREES.has(this.cellAt(x, z).type); }

  texture(scene: Scene): RawTexture {
    const t = RawTexture.CreateRGBATexture(this.data, this.nx, this.nz, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    return t;
  }

  /** Uniformes para o terreno: origem e lado da célula; tamanho da grelha. */
  get grid(): [number, number, number, number] { return [this.x0, this.z0, this.C, 0]; }
  get size(): [number, number, number, number] { return [this.nx, this.nz, 1 / this.nx, 1 / this.nz]; }

  /**
   * Fronteiras das parcelas que levam muro: polígono de cada célula (recorte pelos semiplanos das
   * vizinhas), e cada lado partilhado tratado uma só vez.
   */
  wallSegments(): { ax: number; az: number; bx: number; bz: number }[] {
    const out: { ax: number; az: number; bx: number; bz: number }[] = [];
    const typeOf = (i: number, j: number) => (this.data[(j * this.nx + i) * 4 + 2] >> 4) as FieldType;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const ta = typeOf(i, j);
      const [ax, az] = this.point(i, j);
      // polígono inicial: quadrado grande à volta do ponto; owner = vizinha que criou cada lado
      let poly: { x: number; z: number; o: number }[] = [
        { x: ax - 3 * this.C, z: az - 3 * this.C, o: -1 }, { x: ax + 3 * this.C, z: az - 3 * this.C, o: -1 },
        { x: ax + 3 * this.C, z: az + 3 * this.C, o: -1 }, { x: ax - 3 * this.C, z: az + 3 * this.C, o: -1 }
      ];
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        if (!di && !dj) continue;
        const bi = i + di, bj = j + dj;
        if (bi < 0 || bj < 0 || bi >= this.nx || bj >= this.nz) continue;
        const [bx, bz] = this.point(bi, bj);
        const nx = bx - ax, nz = bz - az, mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const side = (p: { x: number; z: number }) => (p.x - mx) * nx + (p.z - mz) * nz; // <= 0: lado de A
        const owner = bj * this.nx + bi;
        const next: typeof poly = [];
        for (let k = 0; k < poly.length; k++) {
          const p = poly[k], q = poly[(k + 1) % poly.length];
          const sp = side(p), sq = side(q);
          if (sp <= 0) next.push(p);
          if ((sp <= 0) !== (sq <= 0)) {
            const f = sp / (sp - sq);
            // o lado que começa no ponto de corte de entrada pertence à vizinha B
            next.push({ x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, o: sp <= 0 ? owner : p.o });
          }
        }
        poly = next;
        if (poly.length < 3) break;
      }
      const idA = j * this.nx + i;
      for (let k = 0; k < poly.length; k++) {
        const p = poly[k], q = poly[(k + 1) % poly.length];
        const idB = p.o;
        if (idB < 0 || idB < idA) continue; // cada fronteira só uma vez
        const bi = idB % this.nx, bj = Math.floor(idB / this.nx);
        const tb = typeOf(bi, bj);
        if (ta === FieldType.None && tb === FieldType.None) continue;
        const farm = (x: FieldType) => x !== FieldType.None && x !== FieldType.Pasto;
        const r = hash2(Math.min(idA, idB), Math.max(idA, idB), 307);
        const want = farm(ta) || farm(tb) ? 0.85 : ta !== FieldType.None && tb !== FieldType.None ? 0.55 : 0.3;
        if (r < want) out.push({ ax: p.x, az: p.z, bx: q.x, bz: q.z });
      }
    }
    return out;
  }
}

/** Troço de muro de pedra seca com 2,4 m ao longo de +x (base mais larga, cimo irregular, meio enterrado). `lite`: a direito, para longe. */
function wallModel(scene: Scene, lite: boolean, mat: StandardMaterial): Mesh {
  const L = 2.4, H = 0.95, WB = 0.38, WT = 0.24, D = -0.45, ST = lite ? 1 : 6;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const top = (k: number) => (k === 0 || k === ST ? H : H + (hash2(k, 3, 11) - 0.5) * 0.14);
  // lados (z = +1 e z = -1) e cimo, estação a estação
  for (const s of [1, -1]) {
    const base = pos.length / 3;
    for (let k = 0; k <= ST; k++) {
      const x = -L / 2 + (L * k) / ST, h = top(k);
      pos.push(x, D, s * WB, x, h, s * WT);
      uv.push(x / 1.6, D / 1.6, x / 1.6, h / 1.6);
      col.push(0.55, 0.52, 0.5, 1, 1.05, 1.03, 1, 1);
    }
    for (let k = 0; k < ST; k++) {
      const a = base + k * 2;
      if (s > 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const tb = pos.length / 3;
  for (let k = 0; k <= ST; k++) {
    const x = -L / 2 + (L * k) / ST, h = top(k);
    pos.push(x, h + 0.04, WT, x, h + 0.04, -WT);
    uv.push(x / 1.6, 0.2, x / 1.6, 0.5);
    col.push(1.12, 1.1, 1.05, 1, 1.12, 1.1, 1.05, 1);
  }
  for (let k = 0; k < ST; k++) { const a = tb + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  // topos (só se veem nas pontas soltas)
  if (!lite) for (const e of [-1, 1]) {
    const x = (e * L) / 2, h = top(e < 0 ? 0 : ST), b = pos.length / 3;
    pos.push(x, D, WB, x, h, WT, x, h, -WT, x, D, -WB);
    uv.push(0, 0, 0, 0.6, 0.3, 0.6, 0.3, 0);
    col.push(0.6, 0.58, 0.55, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.6, 0.58, 0.55, 1);
    if (e > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const vd = new VertexData();
  vd.positions = pos; vd.uvs = uv; vd.colors = col; vd.indices = idx;
  const nor: number[] = [];
  VertexData.ComputeNormals(pos, idx, nor);
  vd.normals = nor;
  const m = new Mesh('muro', scene);
  vd.applyToMesh(m);
  m.material = mat;
  m.setEnabled(false);
  m.isPickable = false;
  return m;
}

/** Os muros de uma quadrícula. `far` leva todos os troços e faz a sombra; `near` só aparece ao pé da câmara. */
interface Chunk { key: string; near?: Mesh; far?: Mesh; mats: Float32Array; box: BoundingInfo; cx: number; cz: number; c: Vector3 }

/** Muros de pedra seca entre parcelas, por quadrículas que se escondem ao longe. */
export class FieldWalls {
  private chunks: Chunk[] = [];
  count = 0;
  /** Pontos encostados aos muros para a vegetação pôr sebes. */
  hedges: { x: number; z: number }[] = [];

  constructor(scene: Scene, terrain: Terrain, fields: Fields, blocked: (x: number, z: number) => boolean, made: (m: Mesh, far: boolean) => void) {
    const mat = new StandardMaterial('muro', scene);
    mat.diffuseTexture = tex('pedra', scene);
    if (texQuality.high) { mat.bumpTexture = tex('pedra_n', scene); mat.bumpTexture.level = 0.9; }
    mat.diffuseColor = new Color3(1.3, 1.2, 1.04);
    mat.specularColor = Color3.Black();
    const base = wallModel(scene, false, mat), lite = wallModel(scene, true, mat);
    const CS = 400;
    const buckets = new Map<string, { list: Float32Array; n: number }>();
    const m = new Matrix(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
    for (const seg of fields.wallSegments()) {
      // a fronteira é reta no plano deformado: parte-se em troços e cada ponta volta ao mundo
      const dq = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
      if (dq < 1) continue;
      const n = Math.max(1, Math.round(dq / 2.3));
      let prev = unwarp(seg.ax, seg.az);
      for (let k = 0; k < n; k++) {
        const f = (k + 1) / n;
        const cur = unwarp(seg.ax + (seg.bx - seg.ax) * f, seg.az + (seg.bz - seg.az) * f);
        const [x0, z0] = prev, [x1, z1] = cur;
        prev = cur;
        const l = Math.hypot(x1 - x0, z1 - z0);
        if (l < 0.2) continue;
        const yaw = Math.atan2(-(z1 - z0) / l, (x1 - x0) / l);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        if (blocked(mx, mz) || terrain.slopeAt(mx, mz) > 0.45) continue;
        // a cada ~30 m, uma cancela (falha no muro)
        if (hash2(Math.round(mx), Math.round(mz), 309) < 0.035) continue;
        const h0 = terrain.heightAt(x0, z0), h1 = terrain.heightAt(x1, z1);
        const roll = Math.atan2(h1 - h0, l);
        const hs = 0.85 + hash2(Math.round(mx * 3), Math.round(mz * 3), 310) * 0.35;
        s.set((l / 2.4) * 1.02, hs, 1);
        Quaternion.RotationYawPitchRollToRef(yaw, 0, roll, q);
        p.set(mx, (h0 + h1) / 2 - 0.05, mz);
        Matrix.ComposeToRef(s, q, p, m);
        const hh = hash2(Math.round(mx * 2), Math.round(mz * 2), 311);
        if (hh < 0.05) {
          const side = hh < 0.025 ? 1 : -1, nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
          this.hedges.push({ x: mx + nx * 1.3 * side, z: mz + nz * 1.3 * side });
        }
        const key = `${Math.floor(mx / CS)}:${Math.floor(mz / CS)}`;
        let to = buckets.get(key);
        if (!to) buckets.set(key, to = { list: new Float32Array(4096), n: 0 });
        if (to.n === to.list.length) { const more = new Float32Array(to.n * 2); more.set(to.list); to.list = more; }
        m.copyToArray(to.list, to.n); to.n += 16;
        this.count++;
      }
    }
    for (const [key, { list, n }] of buckets) {
      const [cx, cz] = key.split(':').map(Number), mats = list.slice(0, n), box = boundsOf(lite, mats);
      this.chunks.push({ key, mats, box, cx: (cx + 0.5) * CS, cz: (cz + 0.5) * CS, c: box.boundingSphere.center.clone() });
    }
    // São mais de meio milhão de troços no mapa todo: só se passam à placa gráfica os das quadrículas a que a câmara chega.
    this.make = (c, far) => {
      const mesh = stamp(far ? lite : base, `${far ? 'muroslonge' : 'muros'}_${c.key}`);
      mesh.doNotSyncBoundingInfo = true; // (a caixa de todas as instâncias já está calculada)
      mesh.thinInstanceAllowAutomaticStaticBufferRecreation = true;
      mesh.thinInstanceSetBuffer('matrix', c.mats, 16, true);
      mesh.setBoundingInfo(new BoundingInfo(c.box.minimum, c.box.maximum));
      made(mesh, far);
      return mesh;
    };
  }
  private make: (c: Chunk, far: boolean) => Mesh;

  /** Só as quadrículas perto da câmara (os muros são baixos: ao longe não se veem). */
  cull(eye: Vector3, target: Vector3, maxDist: number) {
    for (const c of this.chunks) {
      const vis = Math.hypot(c.cx - target.x, c.cz - target.z) < maxDist + 290, near = vis && Vector3.Distance(c.c, eye) - 290 < 170;
      if (vis) c.far ??= this.make(c, true);
      if (near) c.near ??= this.make(c, false);
      if (c.near) c.near.isVisible = near;
      if (c.far) { c.far.isVisible = vis; c.far.layerMask = near ? SHADOW_ONLY : 0x0fffffff; }
    }
  }

  /** Tira os muros num círculo (onde se constrói ou passa uma estrada). */
  clearAround(x: number, z: number, r: number) {
    for (const c of this.chunks) {
      if (Math.hypot(c.cx - x, c.cz - z) > 300 + r) continue;
      let changed = false;
      for (let i = 0; i < c.mats.length; i += 16) {
        if (Math.hypot(c.mats[i + 12] - x, c.mats[i + 14] - z) > r) continue;
        for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) c.mats[i + k] = 0;
        changed = true;
      }
      if (changed) { c.near?.thinInstanceBufferUpdated('matrix'); c.far?.thinInstanceBufferUpdated('matrix'); }
    }
  }
}
