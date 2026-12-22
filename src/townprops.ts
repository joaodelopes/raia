import type { HouseInstance, HouseKit } from './models';
import { Rng } from './noise';

/**
 * Adereços das vilas (modelos do Blender em edificios.json): lenha, barris e bancos encostados às
 * paredes, laranjeiras, roupa a secar, poços de picota e carroças nos quintais e pátios, e o mesmo
 * à volta das casas do arrabalde. Só se põem onde não tocam em casas, ruas, muralha ou castelo.
 */
export interface PropHouse { x: number; z: number; rot: number; hw: number; hd: number; outer: boolean }

export interface PropInput {
  kit: HouseKit;
  houses: PropHouse[];
  streets: { x: number; z: number }[][];
  streetW: number[];
  /** Dentro do recinto amuralhado, com margem (m) às muralhas. */
  inside: (x: number, z: number, margin: number) => boolean;
  /** Zonas reservadas (castelo, adro da igreja). */
  keepOut: (x: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  /** Caixa do recinto, para varrer os quintais. */
  box: { x0: number; z0: number; x1: number; z1: number };
  seed: number;
}

const WALL = ['lenha', 'barris', 'banco', 'lenha', 'barris'];
const YARD: [string, number, number][] = [ // nome, peso, raio livre
  ['laranjeira', 4, 1.9], ['estendal', 1.6, 2.2], ['poco', 0.8, 1.9], ['carroca', 0.9, 2.4], ['lenha', 1, 1.5], ['barris', 0.8, 1.3], ['horta', 1.3, 4.2]
];

export function townProps(o: PropInput): HouseInstance[] {
  const { kit, ground } = o;
  const idx = new Map<string, number>();
  for (const n of new Set([...WALL, ...YARD.map(y => y[0])])) idx.set(n, kit.index(n));
  if ([...idx.values()].some(k => k < 0)) return []; // modelos ainda não cozidos
  const rng = new Rng(o.seed);
  const out: HouseInstance[] = [];

  // Grelhas de procura: casas (retângulos rodados), troços de rua e adereços já postos.
  const G = 12, key = (i: number, j: number) => i * 100003 + j;
  const hGrid = new Map<number, PropHouse[]>();
  for (const h of o.houses) {
    const r = Math.hypot(h.hw, h.hd);
    for (let i = Math.floor((h.x - r) / G); i <= Math.floor((h.x + r) / G); i++)
      for (let j = Math.floor((h.z - r) / G); j <= Math.floor((h.z + r) / G); j++) {
        const k = key(i, j); if (!hGrid.has(k)) hGrid.set(k, []); hGrid.get(k)!.push(h);
      }
  }
  const sGrid = new Map<number, [number, number, number, number, number][]>();
  o.streets.forEach((line, li) => {
    const hw = o.streetW[li] / 2;
    for (let s = 1; s < line.length; s++) {
      const a = line[s - 1], b = line[s];
      for (let i = Math.floor((Math.min(a.x, b.x) - hw) / G); i <= Math.floor((Math.max(a.x, b.x) + hw) / G); i++)
        for (let j = Math.floor((Math.min(a.z, b.z) - hw) / G); j <= Math.floor((Math.max(a.z, b.z) + hw) / G); j++) {
          const k = key(i, j); if (!sGrid.has(k)) sGrid.set(k, []); sGrid.get(k)!.push([a.x, a.z, b.x, b.z, hw]);
        }
    }
  });
  const placed = new Map<number, { x: number; z: number; r: number }[]>();

  const blocked = (x: number, z: number, r: number, own?: PropHouse) => {
    const i = Math.floor(x / G), j = Math.floor(z / G);
    for (const h of hGrid.get(key(i, j)) ?? []) {
      if (h === own) continue;
      const dx = x - h.x, dz = z - h.z, c = Math.cos(h.rot), s = Math.sin(h.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < h.hw + r && Math.abs(lz) < h.hd + r) return true;
    }
    for (const [ax, az, bx, bz, hw] of sGrid.get(key(i, j)) ?? []) {
      const ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / L2));
      if (Math.hypot(x - ax - ux * t, z - az - uz * t) < hw + r + 0.3) return true;
    }
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++)
      for (const p of placed.get(key(a, b)) ?? []) if (Math.hypot(x - p.x, z - p.z) < p.r + r + 0.6) return true;
    return false;
  };
  const put = (name: string, x: number, z: number, rot: number, r: number, sc = 1) => {
    const y = Math.min(ground(x, z), ground(x - r * 0.6, z), ground(x + r * 0.6, z), ground(x, z - r * 0.6), ground(x, z + r * 0.6)) - 0.04;
    out.push({ variant: idx.get(name)!, x, y, z, rot, sx: sc, sy: sc, sz: sc, tint: [1, 1, 1] });
    const k = key(Math.floor(x / G), Math.floor(z / G));
    if (!placed.has(k)) placed.set(k, []);
    placed.get(k)!.push({ x, z, r });
  };
  const ok = (x: number, z: number, r: number, outer: boolean, own?: PropHouse) =>
    (outer ? !o.inside(x, z, -4) : o.inside(x, z, 4 + r)) && !o.keepOut(x, z) && !blocked(x, z, r, own);

  // 1) Encostados às paredes: lenha, barris, bancos com vasos (de frente para fora da casa).
  for (const h of o.houses) {
    const n = h.outer ? 2 : rng.next() < 0.45 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      const name = WALL[Math.floor(rng.next() * WALL.length)];
      const side = rng.next() < 0.5 ? -1 : 1, lx = rng.range(-h.hw + 1.4, h.hw - 1.4), lz = side * (h.hd + 0.8);
      const c = Math.cos(h.rot), s = Math.sin(h.rot);
      const x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c;
      const rot = side < 0 ? h.rot : h.rot + Math.PI;
      if (ok(x, z, 0.9, h.outer, h)) put(name, x, z, rot + rng.range(-0.08, 0.08), 0.9);
    }
  }
  // 2) Quintais e pátios dentro de muralhas: varre o recinto e enche os vazios.
  const wsum = YARD.reduce((a, y) => a + y[1], 0);
  const pick = () => { let r = rng.next() * wsum; for (const y of YARD) if ((r -= y[1]) <= 0) return y; return YARD[0]; };
  for (let x = o.box.x0; x < o.box.x1; x += 3.6) for (let z = o.box.z0; z < o.box.z1; z += 3.6) {
    if (rng.next() > 0.7) continue;
    const [name, , r] = pick();
    const px = x + rng.range(-1.4, 1.4), pz = z + rng.range(-1.4, 1.4);
    if (ok(px, pz, r, false)) put(name, px, pz, rng.next() * Math.PI * 2, r, name === 'laranjeira' ? rng.range(1.15, 1.45) : 1);
  }
  // 3) Arrabalde: cada casa de fora com o seu quintal (laranjeira, roupa, poço ou carroça).
  for (const h of o.houses) {
    if (!h.outer) continue;
    for (let k = 0; k < 3; k++) {
      const [name, , r] = k === 0 ? YARD[0] : pick();
      const a = rng.next() * Math.PI * 2, d = Math.hypot(h.hw, h.hd) + r + rng.range(0.8, 3.5);
      const x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
      if (ok(x, z, r, true, h)) put(name, x, z, rng.next() * Math.PI * 2, r, name === 'laranjeira' ? rng.range(1.15, 1.45) : 1);
    }
  }
  return out;
}
