import { Mesh, Scene, StandardMaterial, SubMesh, Color3, VertexData, FresnelParameters, Texture, DynamicTexture, MaterialPluginBase, type Material, type UniformBuffer } from '@babylonjs/core';
import { hour } from './daylight';
import type { Terrain } from './terrain';
import { tex } from './textures';

export interface RiverPoint { x: number; z: number; y: number; w: number; }

/**
 * Rio Sever e ribeiras, traçados a partir do relevo real (tools/rivers.py).
 * O leito é escavado no terreno e a água é uma fita com margens que mergulham no chão.
 */
export class Rivers {
  readonly lines: RiverPoint[][];
  private grid = new Map<number, [RiverPoint, RiverPoint][]>();
  private around = new Map<number, [RiverPoint, RiverPoint][]>();
  private static CELL = 200;

  constructor(lines: number[][][], halfW = 6900, halfD = 5000) {
    // Afluentes acabam um pouco antes do eixo do rio principal (evita sobreposição na confluência).
    this.lines = lines.map(l => {
      const pts = l.map(([x, z, y, w]) => ({ x, z, y, w }));
      const end = pts[pts.length - 1];
      const atEdge = Math.abs(end.x) > halfW - 60 || Math.abs(end.z) > halfD - 60;
      return atEdge ? pts : pts.slice(0, Math.max(2, pts.length - 6));
    });
    for (const l of this.lines) for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1];
      const k = this.key((a.x + b.x) / 2, (a.z + b.z) / 2);
      let arr = this.grid.get(k);
      if (!arr) this.grid.set(k, (arr = []));
      arr.push([a, b]);
    }
  }

  static async load(base: string): Promise<Rivers> {
    const j = await fetch(`${base}data/rios.json`).then(r => r.json());
    return new Rivers(j.lines);
  }

  private key(x: number, z: number) { return Math.floor(x / Rivers.CELL) * 100003 + Math.floor(z / Rivers.CELL); }

  /** Os troços desta quadrícula e das oito à volta. */
  private close(x: number, z: number) {
    const k = this.key(x, z);
    let near = this.around.get(k);
    if (!near) { near = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.push(...(this.grid.get(k + i * 100003 + j) ?? [])); this.around.set(k, near); }
    return near;
  }

  /** Segmento mais próximo: distância ao eixo, nível e largura da água ali. */
  nearest(x: number, z: number): { d: number; y: number; w: number } {
    let min = Infinity, y = 0, w = 0; // (distâncias ao quadrado: isto pergunta-se centenas de milhares de vezes a abrir)
    for (const [a, b] of this.close(x, z)) {
      const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L));
      const ex = x - a.x - t * dx, ez = z - a.z - t * dz, d = ex * ex + ez * ez;
      if (d < min) { min = d; y = a.y + (b.y - a.y) * t; w = a.w + (b.w - a.w) * t; }
    }
    return { d: Math.sqrt(min), y, w };
  }

  /** Nível da água à volta deste sítio, sem degraus onde dois rios se juntam (undefined: não há nenhum por perto). */
  level(x: number, z: number): { y: number; d: number; w: number } | undefined {
    let sum = 0, y = 0, w = 0, d = Infinity;
    for (const [a] of this.close(x, z)) { const q = (a.x - x) ** 2 + (a.z - z) ** 2, k = 1 / (q * q + 1e5); sum += k; y += a.y * k; w += a.w * k; d = Math.min(d, q); }
    return sum ? { y: y / sum, w: w / sum, d: Math.sqrt(d) } : undefined;
  }

  /** Distância à margem (negativa dentro de água). */
  distToWater(x: number, z: number) {
    const n = this.nearest(x, z);
    return n.d - n.w / 2;
  }

  /** Escava o leito no relevo (antes de criar a malha do terreno). */
  carve(t: Terrain) {
    const m = t.meta, n = m.n, H = t.heights as Float32Array;
    const cell = m.widthM / (n - 1);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = (c / (n - 1) - 0.5) * m.widthM, z = (0.5 - r / (n - 1)) * m.depthM;
      const nr = this.nearest(x, z);
      if (nr.d > nr.w / 2 + cell) continue;
      // Fundo 1,6 m abaixo da água; a margem sobe até 1 m acima à distância de uma célula.
      const e = Math.max(0, nr.d - nr.w / 2 - cell * 0.25) / (cell * 0.75);
      const target = m.minH + nr.y - 1.6 + e * 2.6;
      if (H[r * n + c] > target) H[r * n + c] = target;
    }
  }

  /** Malha da água: fita com 6 colunas (margens que mergulham, baixios claros, fundo escuro). */
  build(scene: Scene, high: boolean, cellM: number): Mesh {
    const pos: number[] = [], col: number[] = [], uv: number[] = [];
    // Os rios correm o mapa inteiro: repartidos por quadrículas, só se desenha a água que está à vista.
    const cells = new Map<string, number[]>();
    const shallow = [0.3, 0.47, 0.4], deep = [0.09, 0.29, 0.35];
    let base = 0;
    this.lines.forEach((l, li) => {
      if (l.length < 2) return;
      let dist = 0;
      for (let i = 0; i < l.length; i++) {
        const p = l[i], a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)];
        if (i > 0) dist += Math.hypot(p.x - l[i - 1].x, p.z - l[i - 1].z);
        let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const nx = -tz, nz = tx;
        // Na nascente começa por um fio de água.
        const spring = Math.min(1, (i + 1) / 14), hw = (p.w / 2 + cellM * 0.3) * (Math.abs(l[0].x) > 6800 || Math.abs(l[0].z) > 4900 ? 1 : spring * (2 - spring));
        const y = p.y + 0.15 + li * 0.004; // evita cintilação onde as ribeiras se juntam
        const cols: [number, number, number[]][] = [
          [-(hw + 8), -3, shallow], [-hw, 0, shallow], [-hw * 0.35, 0, deep], [hw * 0.35, 0, deep], [hw, 0, shallow], [hw + 8, -3, shallow]
        ];
        for (const [off, dy, c] of cols) {
          pos.push(p.x + nx * off, y + dy, p.z + nz * off);
          col.push(c[0], c[1], c[2], 1);
          uv.push(off / 18, dist / 18);
        }
        if (i > 0) {
          const s0 = base + (i - 1) * 6, s1 = base + i * 6, key = `${Math.floor(p.x / 2000)}_${Math.floor(p.z / 2000)}`;
          const idx = cells.get(key) ?? []; cells.set(key, idx);
          for (let k = 0; k < 5; k++) idx.push(s0 + k, s1 + k, s0 + k + 1, s0 + k + 1, s1 + k, s1 + k + 1);
        }
      }
      base += l.length * 6;
    });
    const parts = [...cells.values()], idx = parts.flat();
    const vd = new VertexData();
    vd.positions = pos; vd.indices = idx; vd.colors = col; vd.uvs = uv;
    const nr: number[] = [];
    VertexData.ComputeNormals(pos, idx, nr);
    // Garante normais para cima (a fita pode ter ficado com a ordem trocada).
    if (nr[1] < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      for (let i = 0; i < nr.length; i++) nr[i] = -nr[i];
    }
    vd.normals = nr;
    const mesh = new Mesh('agua', scene);
    vd.applyToMesh(mesh, false);
    mesh.subMeshes = [];
    let from = 0;
    for (const q of parts) { SubMesh.CreateFromIndices(0, from, q.length, mesh); from += q.length; }
    mesh.isPickable = false;

    const mat = new StandardMaterial('agua', scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(1.0, 0.92, 0.75);
    mat.specularPower = 180;
    mat.backFaceCulling = false;
    // Reflexo do céu (textura equirretangular pintada), mais forte nos ângulos rasantes;
    // as ondas do mapa de relevo partem o reflexo.
    mat.reflectionTexture = skyReflection(scene);
    mat.reflectionTexture.level = 0.44;
    mat.reflectionFresnelParameters = new FresnelParameters();
    mat.reflectionFresnelParameters.bias = 0.06;
    mat.reflectionFresnelParameters.power = 2.2;
    mat.reflectionFresnelParameters.leftColor = Color3.White();
    mat.reflectionFresnelParameters.rightColor = Color3.Black();
    if (high) {
      const bump = tex('agua_n', scene);
      mat.bumpTexture = bump;
      bump.level = 0.45;
      const b2 = bump as Texture;
      // A corrente: as ondas descem o rio (v aumenta para jusante).
      scene.onBeforeRenderObservable.add(() => { b2.vOffset -= scene.getEngine().getDeltaTime() * 0.00006; });
    }
    new WaterPlugin(mat);
    mesh.material = mat;
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

/**
 * Água de desenho animado, igual nas duas qualidades: riscos claros que descem com a corrente, as árvores das margens
 * a refletirem-se em verde-escuro e brilhos do sol a piscar (dourados ao fim do dia, frios ao luar).
 */
class WaterPlugin extends MaterialPluginBase {
  constructor(material: Material) { super(material, 'Water', 170, { WATER: false }); this._enable(true); }
  getClassName() { return 'WaterPlugin'; }
  prepareDefinesBeforeAttributes(defines: Record<string, unknown>) { defines._needUVs = true; }
  prepareDefines(defines: Record<string, unknown>) { defines.WATER = true; }
  getUniforms() { return { ubo: [{ name: 'waT', size: 4, type: 'vec4' }], fragment: '#ifdef WATER\nuniform vec4 waT;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('waT', (performance.now() / 1000) % 3600, hour.gold, hour.night, 0); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef WATER\nvarying vec3 vWaPos;\nvarying vec2 vWaUV;\n#endif\n',
      CUSTOM_VERTEX_MAIN_END: '#ifdef WATER\nvWaPos = worldPos.xyz;\n#ifdef UV1\nvWaUV = uv;\n#else\nvWaUV = position.xz / 18.0;\n#endif\n#endif\n'
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef WATER
varying vec3 vWaPos;
varying vec2 vWaUV;
float waHash(vec2 p) { p = mod(p, 512.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float waNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(waHash(i), waHash(i + vec2(1.0, 0.0)), u.x), mix(waHash(i + vec2(0.0, 1.0)), waHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef WATER
float waShore = smoothstep(0.1, 0.27, vColor.r), waDark = 0.0;
{
  float n = waNoise(vec2(vWaUV.x * 2.6, vWaUV.y * 0.8 - waT.x * 0.16));
  float dark = smoothstep(0.32, 0.62, waNoise(vec2(vWaUV.x * 1.4 + 5.0, vWaUV.y * 1.9)) * 0.75 + n * 0.25);
  waDark = waShore * dark; baseColor.rgb *= 0.84 + 0.4 * n;
}
#endif
`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `#ifdef WATER
{
  float far = length(vWaPos - vEyePosition.xyz), t = waT.x;
  color.rgb = mix(color.rgb, vec3(0.06, 0.2, 0.13) * (1.0 - 0.5 * waT.z), waDark * 0.34);
  // Riscos da corrente: linhas finas entre duas ondas, compridas no sentido do rio.
  float a = waNoise(vec2(vWaUV.x * 4.2 + sin(vWaUV.y * 1.7) * 0.3, vWaUV.y * 1.15 - t * 0.3)), b = waNoise(vec2(vWaUV.x * 6.4 + 7.0, vWaUV.y * 2.1 - t * 0.46));
  float line = 1.0 - smoothstep(0.0, 0.085, abs(a - b)), day = 1.0 - 0.72 * waT.z;
  vec3 tint = mix(vec3(1.0, 1.0, 0.98), vec3(1.0, 0.8, 0.46), waT.y);
  color.rgb = mix(color.rgb, mix(vec3(0.78, 0.93, 1.0), tint, 0.5) * day, line * 0.42 * smoothstep(0.35, 0.6, b) * (1.0 - smoothstep(420.0, 1100.0, far)));
  // Brilhos: pintas que acendem e apagam; ao longe são maiores, para não tremerem.
  float s0 = waNoise(vWaPos.xz * 1.25 + vec2(t * 0.75, -t * 0.55)) * waNoise(vWaPos.zx * 1.7 - vec2(t * 0.6, t * 0.85));
  float s1 = waNoise(vWaPos.xz * 0.3 + vec2(t * 0.42, -t * 0.3)) * waNoise(vWaPos.zx * 0.41 - vec2(t * 0.35, t * 0.5));
  float spark = mix(smoothstep(0.6, 0.68, s0), smoothstep(0.57, 0.68, s1) * 0.7, smoothstep(110.0, 260.0, far)) * (1.0 - 0.45 * waShore);
  color.rgb += tint * spark * (0.55 + 0.5 * waT.y) * (1.0 - 0.62 * waT.z) * (1.0 - smoothstep(900.0, 2200.0, far));
}
#endif
`
    };
  }
}

/** Céu para reflexos: zénite azul em cima, horizonte claro ao meio, algumas nuvens. */
function skyReflection(scene: Scene): Texture {
  const W = 256, H = 128;
  const t = new DynamicTexture('ceuReflexo', { width: W, height: H }, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#4f86c9'); g.addColorStop(0.38, '#8fb7de'); g.addColorStop(0.5, '#e9e1cf');
  g.addColorStop(0.56, '#9aa77a'); g.addColorStop(1, '#5d6b45');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = H * (0.18 + rnd() * 0.28), r = 6 + rnd() * 16;
    const cg = ctx.createRadialGradient(x, y, 0, x, y, r);
    cg.addColorStop(0, 'rgba(255,255,255,0.85)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  }
  t.update(true);
  t.coordinatesMode = Texture.EQUIRECTANGULAR_MODE;
  return t;
}
