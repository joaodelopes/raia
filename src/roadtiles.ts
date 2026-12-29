import { Material, MaterialPluginBase, Mesh, Scene, VertexData, type UniformBuffer } from '@babylonjs/core';
import { CELL, cellOf, keyOf, type Grid } from './sim/grid';
import { hash2 } from './noise';
import { seen } from './season-look';

/** Meia-largura (m) do piso; o resto do quadrado é berma. */
export const HALF = 2.5;
const EDGE = CELL / 2, FADE = 1;
/** Raio (m) dos cantos: por fora, onde a rua dobra ou acaba, e por dentro, onde duas ruas se juntam. */
const ROUND = 2.5, NOOK = EDGE - HALF;
/** Linhas de vértices de um lado ao outro do quadrado (mais juntas na beira), ao comprido nas retas, e nos cantos. */
const ACROSS = [-HALF - FADE, -HALF, -HALF + 0.55, -HALF + 1.1, -HALF + 1.6, 0, HALF - 1.6, HALF - 1.1, HALF - 0.55, HALF, HALF + FADE], ALONG = [-EDGE, -EDGE / 3, EDGE / 3, EDGE];
const FINE = Array.from({ length: 15 }, (_, k) => -EDGE + (k * CELL) / 14);
/** Quadrados por lado de cada malha. */
const CHUNK = 10;

interface Piece { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[]; paved: boolean }
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Cor do piso conforme a distância (m) à beira, para dentro. */
const ramp = (stops: [number, RGB][], d: number): RGB => {
  for (let k = 1; k < stops.length; k++) if (d <= stops[k][0]) return mix(stops[k - 1][1], stops[k][1], Math.max(0, (d - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0])));
  return stops[stops.length - 1][1];
};
/** Calçada: lancil escuro na beira e o meio mais gasto. Terra: trilhos das carroças e erva ao meio. */
const PAVED: [number, RGB][] = [[-FADE, [0.7, 0.72, 0.5]], [0.1, [0.72, 0.69, 0.6]], [0.7, [0.98, 0.95, 0.9]], [HALF, [1.12, 1.1, 1.06]]];
const DIRT: [number, RGB][] = [[-FADE, [0.74, 0.74, 0.5]], [0, [0.86, 0.84, 0.7]], [0.55, [1.06, 1.04, 0.98]], [1.1, [0.8, 0.77, 0.72]], [1.6, [1.06, 1.03, 0.95]], [HALF, [0.86, 0.92, 0.66]]];
const TINT = { paved: [1.4, 1.27, 1.08] as RGB, dirt: [1.42, 1.72, 1.75] as RGB };

/**
 * Beira das ruas e estradas: em vez de um corte a régua, as pedras (ou a terra) acabam aos bocados na erva, e a erva ao
 * lado está pisada. O alfa dos vértices diz quão dentro da rua se está; o desenho da pedra e um ruído do sítio decidem,
 * ponto a ponto, onde acaba. O piso também muda com o ano: escurece com a chuva e no inverno guarda neve na beira.
 */
export class RoadEdgePlugin extends MaterialPluginBase {
  /** `verge`: quanta erva pisada fica à beira (só nas ruas da grelha, que têm onde a pôr). */
  constructor(material: Material, private ragged: number, private verge = 0) {
    super(material, 'RoadEdge', 190, { ROADEDGE: false });
    this._enable(true);
  }
  getClassName() { return 'RoadEdgePlugin'; }
  prepareDefines(defines: Record<string, unknown>) { defines.ROADEDGE = true; }
  getUniforms() { return { ubo: [{ name: 'roadK', size: 4, type: 'vec4' }], fragment: '#ifdef ROADEDGE\nuniform vec4 roadK;\n#endif\n' }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4('roadK', this.ragged, this.verge, seen.w[2] * 0.5 + seen.w[3], seen.snow); }
  getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef ROADEDGE
float reHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float reNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(reHash(i), reHash(i + vec2(1.0, 0.0)), u.x), mix(reHash(i + vec2(0.0, 1.0)), reHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#endif
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `#ifdef ROADEDGE
#ifdef VERTEXALPHA
{
  float n = reNoise(vPositionW.xz * 0.8) * 0.55 + reNoise(vPositionW.xz * 3.1) * 0.45, lum = dot(baseColor.rgb, vec3(0.34));
  float cut = 0.18 + roadK.y * 0.42 + roadK.x * n - 0.3 * clamp(lum - 0.45, -0.3, 0.3), a = vColor.a;
  alpha = max(smoothstep(cut, cut + 0.16, a), roadK.y * 0.62 * smoothstep(0.0, 0.55, a + 0.3 * (n - 0.5)) * step(0.004, a));
  baseColor.rgb *= 1.0 - 0.2 * roadK.z;
  // A neve fica na beira, onde ninguém passa.
  baseColor.rgb = mix(baseColor.rgb, vec3(0.82, 0.85, 0.92), smoothstep(0.5, 0.62, n + 0.75 * roadK.w - 0.62 * a) * step(0.004, roadK.w) * 0.85);
}
#endif
#endif
`
    };
  }
}

/**
 * Ruas da grelha: cada quadrado é um ladrilho que se liga aos vizinhos, por isso as retas são retas, as esquinas
 * dobram em curva curta e os cruzamentos batem certo. Só se refaz o que mudou.
 */
export class RoadTiles {
  private cells = new Set<number>();
  private pieces = new Map<number, Piece>();
  private chunks = new Map<string, Mesh[]>();
  private dirty = new Set<number>();

  constructor(private scene: Scene, private grid: Grid, private mats: { paved: Material; dirt: Material },
    private height: (x: number, z: number) => number, private paved: (i: number, j: number) => boolean, private onMesh: (m: Mesh) => void) {}

  has(k: number) { return this.cells.has(k); }

  /** Põe a rede como `next` manda; devolve os quadrados novos. */
  set(next: Set<number>): number[] {
    const fresh = [...next].filter(k => !this.cells.has(k)), gone = [...this.cells].filter(k => !next.has(k));
    this.cells = new Set(next);
    for (const k of [...fresh, ...gone]) {
      const [i, j] = cellOf(k);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.dirty.add(keyOf(i + a, j + b));
    }
    return fresh;
  }

  /** O chão mexeu neste círculo: assenta outra vez as ruas. */
  touch(x: number, z: number, r: number) {
    const [ci, cj] = this.grid.cellAt(x, z), n = Math.ceil(r / CELL) + 1;
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) if (this.cells.has(keyOf(i, j))) this.dirty.add(keyOf(i, j));
  }

  /** Refaz as malhas dos quadrados que mudaram. */
  flush() {
    if (!this.dirty.size) return;
    const redo = new Set<string>();
    for (const k of this.dirty) {
      const [i, j] = cellOf(k);
      if (this.cells.has(k)) this.pieces.set(k, this.tile(i, j)); else if (!this.pieces.delete(k)) continue;
      redo.add(`${Math.floor(i / CHUNK)},${Math.floor(j / CHUNK)}`);
    }
    this.dirty.clear();
    for (const c of redo) {
      for (const m of this.chunks.get(c) ?? []) m.dispose();
      const [ci, cj] = c.split(',').map(Number), mine: Piece[] = [];
      for (let i = 0; i < CHUNK; i++) for (let j = 0; j < CHUNK; j++) { const p = this.pieces.get(keyOf(ci * CHUNK + i, cj * CHUNK + j)); if (p) mine.push(p); }
      this.chunks.set(c, [true, false].flatMap(paved => this.merge(mine.filter(p => p.paved === paved), paved)));
    }
  }

  private merge(parts: Piece[], paved: boolean): Mesh[] {
    if (!parts.length) return [];
    const vd = new VertexData(), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (const p of parts) {
      const n = pos.length / 3;
      for (const v of p.pos) pos.push(v);
      for (const v of p.nor) nor.push(v);
      for (const v of p.uv) uv.push(v);
      for (const v of p.col) col.push(v);
      for (const v of p.idx) idx.push(v + n);
    }
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.colors = col; vd.indices = idx;
    const m = new Mesh(paved ? 'ruas_calcada' : 'ruas_terra', this.scene);
    vd.applyToMesh(m);
    m.hasVertexAlpha = true;
    m.alphaIndex = 1; // antes de tudo o que se pinta por cima do chão (as luzes da noite, as marcas de construção)
    m.material = paved ? this.mats.paved : this.mats.dirt;
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.onMesh(m);
    return [m];
  }

  /** Distância (m) do ponto (u, v) do quadrado à beira do piso: positiva por dentro. */
  private depth(i: number, j: number): (u: number, v: number) => number {
    const on = (a: number, b: number) => this.cells.has(keyOf(i + a, j + b));
    const E = on(1, 0), O = on(-1, 0), N = on(0, 1), S = on(0, -1);
    /** Cantos do quadrado: [lado u, lado v, há rua dos dois lados, não há em nenhum]. */
    const corner = ([[1, 1, E, N], [1, -1, E, S], [-1, 1, O, N], [-1, -1, O, S]] as [number, number, boolean, boolean][]).filter(([a, b, p, q]) => (p && q ? !on(a, b) : !p && !q));
    return (u, v) => {
      let d = HALF;
      if (!E) d = Math.min(d, HALF - u);
      if (!O) d = Math.min(d, HALF + u);
      if (!N) d = Math.min(d, HALF - v);
      if (!S) d = Math.min(d, HALF + v);
      for (const [a, b, both] of corner) {
        if (both) d = Math.min(d, Math.hypot(Math.max(0, HALF + NOOK - a * u), Math.max(0, HALF + NOOK - b * v)) - NOOK); // canto de erva entre duas ruas
        else { const p = a * u - HALF + ROUND, q = b * v - HALF + ROUND; if (p > 0 && q > 0) d = Math.min(d, ROUND - Math.hypot(p, q)); }
      }
      return d;
    };
  }

  private tile(i: number, j: number): Piece {
    const on = (a: number, b: number) => this.cells.has(keyOf(i + a, j + b));
    const alongV = on(0, 1) && on(0, -1) && !on(1, 0) && !on(-1, 0), alongU = on(1, 0) && on(-1, 0) && !on(0, 1) && !on(0, -1);
    const U = alongV ? ACROSS : alongU ? ALONG : FINE, V = alongU ? ACROSS : alongV ? ALONG : FINE;
    const depth = this.depth(i, j), paved = this.paved(i, j), tint = paved ? TINT.paved : TINT.dirt, size = paved ? 4.5 : 6;
    const p: Piece = { pos: [], nor: [], uv: [], col: [], idx: [], paved }, w = U.length, alpha: number[] = [];
    V.forEach((v, b) => U.forEach((u, a) => {
      const gx = i * CELL + u, gz = j * CELL + v, { x, z } = this.grid.world(gx, gz), d = depth(u, v);
      const al = Math.max(0, Math.min(1, (d + FADE) / (FADE + 0.7)));
      const c = ramp(paved ? PAVED : DIRT, d), k = 0.95 + 0.1 * hash2(Math.round(gx / CELL), Math.round(gz / CELL), 5);
      p.pos.push(x, this.height(x, z), z);
      p.uv.push(gx / size, gz / size); // as pedras alinham com a rua
      p.col.push(c[0] * k * tint[0], c[1] * k * tint[1], c[2] * k * tint[2], al);
      alpha.push(al);
      if (a && b) {
        const q = b * w + a, o = [q - w - 1, q - w, q - 1, q];
        if (o.some(n => alpha[n] > 0)) p.idx.push(o[0], o[1], o[2], o[1], o[3], o[2]);
      }
    }));
    VertexData.ComputeNormals(p.pos, p.idx, p.nor);
    let up = 0;
    for (let n = 1; n < p.nor.length; n += 3) up += p.nor[n];
    if (up < 0) for (let n = 0; n < p.nor.length; n++) p.nor[n] = -p.nor[n];
    return p;
  }
}
