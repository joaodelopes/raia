import { VertexData, Matrix, Vector3, Quaternion, Mesh, Scene, Color3, Color4, StandardMaterial, MultiMaterial, SubMesh } from '@babylonjs/core';
import { TEX_MEAN } from './texmeta';
import { tex, texQuality, TriplanarPlugin } from './textures';
export { tex };

export type RGB = [number, number, number];

/** Materiais com textura própria. 'plain' = só cor por vértice. */
export type Slot = 'plain' | 'cal' | 'telha' | 'pedra' | 'madeira' | 'folha' | 'rocha';
export const SLOTS: Slot[] = ['plain', 'cal', 'telha', 'pedra', 'madeira', 'folha', 'rocha'];
/** Metros cobertos por uma repetição de cada textura. */
const TILE: Record<Slot, number> = { plain: 4, cal: 3.2, telha: 2.8, pedra: 4.2, madeira: 2.4, folha: 3.2, rocha: 6 };
const slotOf = new Map<RGB, Slot>();
/** Associa uma cor a um material com textura (as chamadas que usam essa cor ficam texturadas). */
export function tag<T extends RGB>(c: T, s: Slot): T { slotOf.set(c, s); return c; }

type UvMode = 'box' | 'cyl' | 'given';
interface Part { vd: VertexData; slot: Slot; }

let rngState = 12345;
const rnd = () => ((rngState = (rngState * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

/**
 * Junta muitas formas simples numa só malha com cores por vértice e UV em metros.
 * Cada material com textura fica numa sub-malha: poucas chamadas de desenho, essencial em telemóvel.
 */
export class Builder {
  private parts: Part[] = [];
  /** Força o material das próximas formas (senão é escolhido pela cor). */
  slot: Slot | null = null;

  private push(vd: VertexData, m: Matrix, color: RGB, jitter = 0, top?: RGB, uv: UvMode = 'box') {
    const slot: Slot = this.slot ?? slotOf.get(color) ?? 'plain';
    // Gradiente vertical opcional (ex.: copa escura em baixo e clara em cima), calculado antes de transformar.
    const pos = vd.positions as ArrayLike<number>;
    const local = Float32Array.from(pos);
    const nrm = Float32Array.from(vd.normals as ArrayLike<number>);
    const n = local.length / 3;
    const S = new Vector3(); m.decompose(S);
    const T = TILE[slot];
    const uvs = new Float32Array(n * 2);
    const ou = rnd() * 7, ov = rnd() * 7; // desfasamento para as peças não ficarem iguais
    if (uv === 'given') {
      const g = vd.uvs as ArrayLike<number>;
      for (let i = 0; i < n * 2; i++) uvs[i] = g[i] / T;
    } else if (uv === 'cyl') {
      const g = vd.uvs as ArrayLike<number>;
      const circ = Math.PI * S.x;
      for (let i = 0; i < n; i++) { uvs[i * 2] = g[i * 2] * circ / T + ou; uvs[i * 2 + 1] = g[i * 2 + 1] * S.y / T + ov; }
    } else {
      for (let i = 0; i < n; i++) {
        const x = local[i * 3] * S.x, y = local[i * 3 + 1] * S.y, z = local[i * 3 + 2] * S.z;
        const ax = Math.abs(nrm[i * 3] / S.x), ay = Math.abs(nrm[i * 3 + 1] / S.y), az = Math.abs(nrm[i * 3 + 2] / S.z);
        let u: number, w: number;
        if (ay >= ax && ay >= az) { u = x; w = z; } else if (ax >= az) { u = z; w = y; } else { u = x; w = y; }
        uvs[i * 2] = u / T + ou; uvs[i * 2 + 1] = w / T + ov;
      }
    }
    vd.transform(m);
    vd.uvs = uvs; vd.tangents = null;
    // Com textura, a cor pedida passa a ser uma tinta relativa à cor média da textura.
    const mean = slot === 'plain' ? null : TEX_MEAN[slot];
    const cols = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const j = jitter ? 1 + (Math.random() - 0.5) * jitter : 1;
      let c = color;
      if (top) {
        const t = Math.max(0, Math.min(1, local[i * 3 + 1] + 0.5));
        const k = t * t;
        c = [color[0] + (top[0] - color[0]) * k, color[1] + (top[1] - color[1]) * k, color[2] + (top[2] - color[2]) * k];
      }
      if (mean) c = [c[0] / mean[0], c[1] / mean[1], c[2] / mean[2]];
      if (!top && (slot === 'cal' || slot === 'pedra')) {
        // Paredes mais sujas junto ao chão: assenta os edifícios no terreno.
        const t = Math.max(0, Math.min(1, (local[i * 3 + 1] + 0.5) * S.y / 2.5));
        const k = 0.8 + 0.2 * t;
        c = [c[0] * k, c[1] * k * 0.99, c[2] * k * 0.97];
      }
      cols[i * 4] = c[0] * j; cols[i * 4 + 1] = c[1] * j; cols[i * 4 + 2] = c[2] * j; cols[i * 4 + 3] = 1;
    }
    vd.colors = cols;
    this.parts.push({ vd, slot });
  }

  static mat(pos: Vector3, scale: Vector3, rotY = 0, rotX = 0, rotZ = 0): Matrix {
    return Matrix.Compose(scale, Quaternion.RotationYawPitchRoll(rotY, rotX, rotZ), pos);
  }

  box(pos: Vector3, size: Vector3, color: RGB, rotY = 0, jitter = 0) {
    this.push(VertexData.CreateBox({ size: 1 }), Builder.mat(pos, size, rotY), color, jitter);
  }

  /** Caixa com rotação completa (yaw, pitch, roll). */
  boxR(pos: Vector3, size: Vector3, color: RGB, rotY: number, rotX: number, rotZ: number) {
    this.push(VertexData.CreateBox({ size: 1 }), Builder.mat(pos, size, rotY, rotX, rotZ), color);
  }

  cylinder(pos: Vector3, diameter: number, height: number, color: RGB, tess = 8, topScale = 1, rotY = 0) {
    this.push(VertexData.CreateCylinder({ height: 1, diameterTop: topScale, diameterBottom: 1, tessellation: tess }),
      Builder.mat(pos, new Vector3(diameter, height, diameter), rotY), color, 0, undefined, 'cyl');
  }

  /** Cilindro com rotação completa (ex.: cumeeira deitada ao longo da casa). */
  cylinderR(pos: Vector3, diameter: number, height: number, color: RGB, tess: number, rotY: number, rotX: number, rotZ: number) {
    this.push(VertexData.CreateCylinder({ height: 1, diameterTop: 1, diameterBottom: 1, tessellation: tess }),
      Builder.mat(pos, new Vector3(diameter, height, diameter), rotY, rotX, rotZ), color, 0, undefined, 'cyl');
  }

  /**
   * Polígono convexo plano (em leque), virado para "outward". Coordenadas locais transformadas por m.
   * uv opcional em metros; sem uv, projeção pela normal.
   */
  poly(pts: Vector3[], outward: Vector3, color: RGB, m: Matrix, uv?: number[], jitter = 0) {
    const positions: number[] = [];
    for (const p of pts) positions.push(p.x, p.y, p.z);
    const idx: number[] = [];
    for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1);
    const nr: number[] = [];
    VertexData.ComputeNormals(positions, idx, nr);
    if (nr[0] * outward.x + nr[1] * outward.y + nr[2] * outward.z < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      for (let i = 0; i < nr.length; i++) nr[i] = -nr[i];
    }
    const vd = new VertexData();
    vd.positions = positions; vd.indices = idx; vd.normals = nr;
    if (uv) vd.uvs = uv;
    this.push(vd, m, color, jitter, undefined, uv ? 'given' : 'box');
  }

  cone(pos: Vector3, diameter: number, height: number, color: RGB, tess = 8) {
    this.push(VertexData.CreateCylinder({ height: 1, diameterTop: 0, diameterBottom: 1, tessellation: tess }),
      Builder.mat(pos, new Vector3(diameter, height, diameter)), color, 0, undefined, 'cyl');
  }

  blob(pos: Vector3, scale: Vector3, color: RGB, jitter = 0.15, subdiv = 1, rotY = 0) {
    const vd = VertexData.CreateIcoSphere({ radius: 0.5, subdivisions: subdiv, flat: true });
    this.push(vd, Builder.mat(pos, scale, rotY), color, jitter);
  }

  /** Copa ou volume arredondado e liso, com gradiente de cor de baixo (color) para cima (top). */
  puff(pos: Vector3, scale: Vector3, color: RGB, top: RGB, subdiv = 2, jitter = 0.06) {
    const vd = VertexData.CreateIcoSphere({ radius: 0.5, subdivisions: subdiv, flat: false });
    // Pequena deformação para não parecer uma bola perfeita.
    const p = vd.positions as number[];
    for (let i = 0; i < p.length; i += 3) {
      const w = 1 + 0.08 * Math.sin(p[i] * 9.1 + p[i + 2] * 7.3) + 0.06 * Math.sin(p[i + 1] * 11.7);
      p[i] *= w; p[i + 1] *= w; p[i + 2] *= w;
    }
    this.push(vd, Builder.mat(pos, scale), color, jitter, top);
  }

  /** Telhado de duas águas: prisma triangular, comprimento ao longo de x local. As empenas levam a cor da parede. */
  gable(pos: Vector3, len: number, width: number, height: number, color: RGB, rotY = 0, ends: RGB = C.cal) {
    const hw = 0.5, hl = 0.5;
    const p = [
      -hl, 0, -hw, hl, 0, -hw, hl, 1, 0, -hl, 1, 0, // água sul
      -hl, 0, hw, -hl, 1, 0, hl, 1, 0, hl, 0, hw,   // água norte
    ];
    const slope = Math.hypot(width / 2, height);
    // u ao longo da cumeeira, v do beiral (0) para a cumeeira (slope), em metros
    const uv = [0, 0, len, 0, len, slope, 0, slope, len, 0, len, slope, 0, slope, 0, 0];
    const idx = [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6];
    const vd = new VertexData();
    vd.positions = p; vd.indices = idx; vd.uvs = uv;
    const nr: number[] = [];
    VertexData.ComputeNormals(p, idx, nr);
    vd.normals = nr;
    const m = Builder.mat(pos, new Vector3(len, height, width), rotY);
    this.push(vd, m, color, 0.06, undefined, 'given');
    const e = new VertexData();
    const pe = [-hl, 0, -hw, -hl, 1, 0, -hl, 0, hw, hl, 0, -hw, hl, 0, hw, hl, 1, 0];
    const ie = [0, 2, 1, 3, 5, 4];
    const ne: number[] = [];
    VertexData.ComputeNormals(pe, ie, ne);
    e.positions = pe; e.indices = ie; e.normals = ne;
    this.push(e, m, ends, 0.03);
  }

  get empty() { return this.parts.length === 0; }

  build(name: string, scene: Scene, material?: StandardMaterial): Mesh {
    const mesh = new Mesh(name, scene);
    if (!this.parts.length) { mesh.material = material ?? vertexColorMaterial(scene); return mesh; }
    // Ordena por material para cada um ficar num bloco contínuo de índices.
    const groups = SLOTS.map(s => this.parts.filter(p => p.slot === s));
    const ordered = groups.flat();
    const ranges: { slot: number; v0: number; vc: number; i0: number; ic: number }[] = [];
    let v0 = 0, i0 = 0;
    groups.forEach((g, si) => {
      if (!g.length) return;
      let vc = 0, ic = 0;
      for (const p of g) { vc += p.vd.positions!.length / 3; ic += p.vd.indices!.length; }
      ranges.push({ slot: si, v0, vc, i0, ic });
      v0 += vc; i0 += ic;
    });
    const [first, ...rest] = ordered.map(p => p.vd);
    first.merge(rest, true);
    first.applyToMesh(mesh, false);
    if (material) { mesh.material = material; return mesh; }
    mesh.material = builderMaterial(scene);
    mesh.subMeshes = [];
    for (const r of ranges) new SubMesh(r.slot, r.v0, r.vc, r.i0, r.ic, mesh);
    return mesh;
  }
}

/** Define a qualidade antes de criar os materiais (relevo nas texturas só em alta). */
export function setBuilderQuality(high: boolean) { texQuality.high = high; }

let shared: StandardMaterial | null = null;
export function vertexColorMaterial(scene: Scene): StandardMaterial {
  if (shared && shared.getScene() === scene) return shared;
  const m = new StandardMaterial('vcol', scene);
  m.specularColor = new Color3(0.04, 0.04, 0.04);
  m.backFaceCulling = false; // telhados abertos por baixo
  m.diffuseColor = Color3.White();
  shared = m;
  return m;
}

let multi: MultiMaterial | null = null;
/** Um material por textura, partilhado por todas as malhas do Builder. */
export function builderMaterial(scene: Scene): MultiMaterial {
  if (multi && multi.getScene() === scene) return multi;
  multi = new MultiMaterial('construido', scene);
  const bump: Partial<Record<Slot, number>> = { telha: 0.7, pedra: 0.8, cal: 0.35, rocha: 0.8 };
  for (const s of SLOTS) {
    if (s === 'plain') { multi.subMaterials.push(vertexColorMaterial(scene)); continue; }
    const m = new StandardMaterial(`mat_${s}`, scene);
    // A folhagem é projetada pelos três eixos no mundo (copas redondas não têm boas UV).
    if (s === 'folha') new TriplanarPlugin(m, tex(s, scene), 1 / TILE.folha);
    else m.diffuseTexture = tex(s, scene);
    m.specularColor = new Color3(0.03, 0.03, 0.03);
    m.backFaceCulling = false;
    if (texQuality.high && bump[s]) { m.bumpTexture = tex(`${s}_n`, scene); m.bumpTexture.level = bump[s]!; }
    multi.subMaterials.push(m);
  }
  return multi;
}

export const C = {
  cal: [0.95, 0.94, 0.9] as RGB,           // cal branca
  barraAzul: [0.1, 0.32, 0.8] as RGB,     // azul anil vivo
  barraOcre: [0.97, 0.7, 0.14] as RGB,    // ocre amarelo
  barraAlmagre: [0.72, 0.22, 0.12] as RGB, // almagre (vermelho de terra)
  telha: [0.8, 0.42, 0.24] as RGB,
  granito: [0.62, 0.6, 0.55] as RGB,
  granitoEsc: [0.5, 0.48, 0.44] as RGB,
  madeira: [0.35, 0.23, 0.14] as RGB,
};
tag(C.cal, 'cal'); tag(C.barraAzul, 'cal'); tag(C.barraOcre, 'cal'); tag(C.barraAlmagre, 'cal');
tag(C.telha, 'telha'); tag(C.granito, 'pedra'); tag(C.granitoEsc, 'pedra'); tag(C.madeira, 'madeira');

export function v(x: number, y: number, z: number) { return new Vector3(x, y, z); }
export { Color4 };
