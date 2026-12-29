import type { Mesh, SubMesh } from '@babylonjs/core';
import { Rng } from './noise';
import type { Geo } from './pack';
import { onSeason, seen } from './season-look';

/** Alfa da cor dos vértices que marca os ramos (ver LEAF_KIND): só se veem no inverno, quando as folhas já caíram. */
export const TWIG = 0.2;

/** A armação de cada árvore de folha caduca: altura a que o tronco abre, alcance da copa, grossura e quantas pernadas. */
const FRAME: Record<string, { fork: number; top: number; wide: number; thick: number; limbs: number; lean: number }> = {
  castanheiro: { fork: 2.9, top: 8.6, wide: 3.3, thick: 0.3, limbs: 6, lean: 0.95 },
  freixo: { fork: 2.6, top: 9.0, wide: 2.1, thick: 0.2, limbs: 5, lean: 0.6 }
};

type V3 = [number, number, number];

/**
 * Junta à árvore os ramos que as folhas escondem no resto do ano. `fine`: 0 só as pernadas (ao longe), 1 com ramos, 2 com
 * raminhos. Os triângulos deles entram na posição `at`, e `twigs` diz quantos índices são, para só se desenharem no inverno.
 */
export function withTwigs(sp: string, g: Geo, fine: 0 | 1 | 2, at: number): Geo & { twigs: number } {
  const F = FRAME[sp];
  if (!F) return { ...g, twigs: 0 };
  const rng = new Rng(sp.length * 977), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], fat = fine === 0 ? 1.7 : 1;
  /** Um ramo: prisma de três lados que afila até à ponta. */
  const limb = (a: V3, b: V3, r0: number, r1: number) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, [x, y, z] = d.map(v => v / L);
    // Dois eixos perpendiculares ao ramo.
    const k = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = [y * k[2] - z * k[1], z * k[0] - x * k[2], x * k[1] - y * k[0]], ul = Math.hypot(...u), U = u.map(v => v / ul), W = [y * U[2] - z * U[1], z * U[0] - x * U[2], x * U[1] - y * U[0]];
    const v0 = pos.length / 3;
    for (const [p, r] of [[a, r0], [b, r1]] as const) for (let i = 0; i < 3; i++) {
      const c = Math.cos((i * Math.PI * 2) / 3), s = Math.sin((i * Math.PI * 2) / 3), n = [U[0] * c + W[0] * s, U[1] * c + W[1] * s, U[2] * c + W[2] * s];
      pos.push(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r); nor.push(...n); col.push(1, 1, 1, TWIG);
    }
    for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; idx.push(v0 + i, v0 + 3 + i, v0 + j, v0 + j, v0 + 3 + i, v0 + 3 + j); }
  };
  const grow = (from: V3, az: number, up: number, len: number, r: number, deep: number) => {
    // Cada ramo dobra a meio, para cima: uma árvore a sério, e não um espanador.
    const e: V3 = [from[0] + Math.cos(az) * Math.cos(up) * len * 0.5, from[1] + Math.sin(up) * len * 0.5, from[2] + Math.sin(az) * Math.cos(up) * len * 0.5], up2 = Math.min(1.45, up + 0.3), az2 = az + rng.range(-0.3, 0.3);
    const end: V3 = [e[0] + Math.cos(az2) * Math.cos(up2) * len * 0.55, e[1] + Math.sin(up2) * len * 0.55, e[2] + Math.sin(az2) * Math.cos(up2) * len * 0.55];
    limb(from, e, r, r * 0.72); limb(e, end, r * 0.72, r * 0.3);
    if (deep <= 0) return;
    for (const [p, k] of [[e, -1], [e, 1], [end, rng.range(-0.6, 0.6)]] as const) grow(p, az2 + k * rng.range(0.6, 1.0), up2 - rng.range(0.1, 0.5), len * rng.range(0.5, 0.66), r * 0.52, deep - 1);
  };
  const start: V3 = [0, F.fork - 0.3, 0], high = F.top - F.fork;
  limb([0, F.fork - 0.8, 0], [0.12, F.fork + high * 0.45, -0.08], F.thick * 1.1 * fat, F.thick * 0.66 * fat);
  grow([0.12, F.fork + high * 0.42, -0.08], rng.range(0, 6), 1.35, high * 0.52, F.thick * 0.66 * fat, fine);
  const n = fine === 0 ? F.limbs - 1 : F.limbs;
  for (let i = 0; i < n; i++) {
    const h = (i % 3) * high * 0.13, a = i * 2.4 + rng.range(-0.3, 0.3);
    grow([start[0], start[1] + 0.2 + h, start[2]], a, Math.PI / 2 - F.lean * rng.range(0.8, 1.1), F.wide * rng.range(1.0, 1.2) * (1 - h / high / 2), F.thick * 0.8 * fat, fine);
  }
  const v = g.positions.length / 3, more = pos.length / 3, join = (a: Float32Array, b: number[]) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const indices = v + more > 65535 ? new Uint32Array(g.indices.length + idx.length) : new Uint16Array(g.indices.length + idx.length);
  indices.set(g.indices.subarray(0, at)); indices.set(idx.map(i => i + v), at); indices.set(g.indices.subarray(at), at + idx.length);
  return { ...g, twigs: idx.length, positions: join(g.positions, pos), normals: join(g.normals, nor), uvs: join(g.uvs, Array.from({ length: more * 2 }, () => 0.5)), colors: join(g.colors!, col), indices };
}

/** O que se desenha de cada parte: os ramos de `twig` a `wood` (com a casca, nas árvores ao longe) e as folhas daí a `end`. */
interface Dress { sub: SubMesh; twig: number; bare: number; wood: number; end: number }
const dressed = new Set<Dress>();
let hooked = false;
/** Onde o LeafSeasonPlugin começa a mostrar os ramos e onde já escondeu as folhas todas. */
const SPROUT = 0.12, BARE = 0.9;
const wear = ({ sub, twig, bare, wood, end }: Dress) => {
  const w = seen.w[3], from = w > SPROUT ? twig : bare, to = w > BARE ? wood : end;
  sub.indexStart = from; sub.indexCount = to - from;
};
/**
 * Veste a árvore com a estação: os ramos só pesam no inverno, e nessa altura pesam eles em vez das folhas.
 * `metadata.twigs` (posto pelo TreeKit) diz onde estão, na última parte da malha.
 */
export function dress(m: Mesh) {
  const T = m.metadata?.twigs as { twig: number; bare: number; wood: number; end: number } | undefined;
  if (!T) return;
  const d: Dress = { sub: m.subMeshes[m.subMeshes.length - 1], ...T };
  dressed.add(d); m.onDisposeObservable.addOnce(() => dressed.delete(d));
  if (!hooked) { hooked = true; onSeason(() => { for (const q of dressed) wear(q); }); }
  wear(d);
}
