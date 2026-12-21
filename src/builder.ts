import { VertexData, Matrix, Vector3, Quaternion, Mesh, Scene, Color3, Color4, StandardMaterial } from '@babylonjs/core';

export type RGB = [number, number, number];

/**
 * Junta muitas formas simples numa só malha com cores por vértice.
 * Uma malha = uma chamada de desenho, o que é essencial em telemóvel.
 */
export class Builder {
  private parts: VertexData[] = [];

  private push(vd: VertexData, m: Matrix, color: RGB, jitter = 0, top?: RGB) {
    // Gradiente vertical opcional (ex.: copa escura em baixo e clara em cima), calculado antes de transformar.
    const local = top ? Float32Array.from(vd.positions as ArrayLike<number>) : null;
    vd.transform(m);
    vd.uvs = null; vd.tangents = null; // só posição, normal e cor
    const n = vd.positions!.length / 3;
    const cols = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const j = jitter ? 1 + (Math.random() - 0.5) * jitter : 1;
      let c = color;
      if (local && top) {
        const t = Math.max(0, Math.min(1, local[i * 3 + 1] + 0.5));
        const k = t * t;
        c = [color[0] + (top[0] - color[0]) * k, color[1] + (top[1] - color[1]) * k, color[2] + (top[2] - color[2]) * k];
      }
      cols[i * 4] = c[0] * j; cols[i * 4 + 1] = c[1] * j; cols[i * 4 + 2] = c[2] * j; cols[i * 4 + 3] = 1;
    }
    vd.colors = cols;
    this.parts.push(vd);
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
      Builder.mat(pos, new Vector3(diameter, height, diameter), rotY), color);
  }

  cone(pos: Vector3, diameter: number, height: number, color: RGB, tess = 8) {
    this.push(VertexData.CreateCylinder({ height: 1, diameterTop: 0, diameterBottom: 1, tessellation: tess }),
      Builder.mat(pos, new Vector3(diameter, height, diameter)), color);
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

  /** Telhado de duas águas: prisma triangular, comprimento ao longo de x local. */
  gable(pos: Vector3, len: number, width: number, height: number, color: RGB, rotY = 0) {
    const hw = 0.5, hl = 0.5;
    const p = [
      -hl, 0, -hw, hl, 0, -hw, hl, 1, 0, -hl, 1, 0, // água sul
      -hl, 0, hw, -hl, 1, 0, hl, 1, 0, hl, 0, hw,   // água norte
      -hl, 0, -hw, -hl, 1, 0, -hl, 0, hw,          // empena oeste
      hl, 0, -hw, hl, 0, hw, hl, 1, 0              // empena este
    ];
    const idx = [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 11, 13, 12];
    const vd = new VertexData();
    vd.positions = p; vd.indices = idx;
    const nr: number[] = [];
    VertexData.ComputeNormals(p, idx, nr);
    vd.normals = nr;
    this.push(vd, Builder.mat(pos, new Vector3(len, height, width), rotY), color, 0.06);
  }

  get empty() { return this.parts.length === 0; }

  build(name: string, scene: Scene, material?: StandardMaterial): Mesh {
    const mesh = new Mesh(name, scene);
    if (this.parts.length) {
      const [first, ...rest] = this.parts;
      first.merge(rest, true);
      first.applyToMesh(mesh, false);
    }
    mesh.material = material ?? vertexColorMaterial(scene);
    return mesh;
  }
}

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

export const C = {
  cal: [0.95, 0.94, 0.9] as RGB,           // cal branca
  barraAzul: [0.18, 0.36, 0.62] as RGB,
  barraOcre: [0.85, 0.62, 0.22] as RGB,
  telha: [0.7, 0.36, 0.22] as RGB,
  granito: [0.62, 0.6, 0.55] as RGB,
  granitoEsc: [0.5, 0.48, 0.44] as RGB,
  madeira: [0.35, 0.23, 0.14] as RGB,
};

export function v(x: number, y: number, z: number) { return new Vector3(x, y, z); }
export { Color4 };
