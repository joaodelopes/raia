import { BUILDINGS, type BuildingType } from '../sim/data';
import type { Building, Game } from '../sim/game';
import { cellOf, keyOf, type Grid } from '../sim/grid';

/**
 * A planta de uma vila em poucas letras, para caber num recado (a sala leva 4 KB por jogador): cada edifício são
 * 7 letras (duas para o tipo e o lado, duas para cada coordenada, uma para a obra) e cada troço direito de rua ou de muralha são 5. Tudo em base 64.
 */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const TYPES = Object.keys(BUILDINGS).filter(t => !BUILDINGS[t as BuildingType].stages && !BUILDINGS[t as BuildingType].era && !BUILDINGS[t as BuildingType].charter) as BuildingType[];
const LIMIT = { buildings: 160, cells: 2400 };
const put = (n: number, w: number) => { let s = ''; for (let k = w - 1; k >= 0; k--) s += ABC[Math.floor(n / 64 ** k) % 64]; return s; };

/** Quadrados em troços a direito: começo, sentido e comprimento. */
function runs(cells: Iterable<number>): string {
  const left = new Set([...cells].sort((a, b) => a - b));
  let out = '';
  for (const k of left) {
    const [i, j] = cellOf(k), len = (a: number, b: number) => { let n = 1; while (n < 32 && left.has(keyOf(i + a * n, j + b * n))) n++; return n; };
    const li = len(1, 0), lj = len(0, 1), n = Math.max(li, lj), d = li >= lj ? 0 : 1;
    for (let q = 0; q < n; q++) left.delete(d ? keyOf(i, j + q) : keyOf(i + q, j));
    out += put(i + 2048, 2) + put(j + 2048, 2) + put(d * 32 + n - 1, 1);
  }
  return out;
}

/** O último número da obra diz o nível: 63 pronto, 62 no segundo, 61 no terceiro; daí para baixo ainda está a ser feito. */
const work = (b: Building) => (b.built >= 1 ? 64 - Math.max(1, Math.min(3, b.level ?? 1)) : Math.min(60, Math.round(b.built * 60)));

/** O que se vê de uma vila. */
export interface Town { stages: number; rising: number; buildings: Pick<Building, 'type' | 'built' | 'lot' | 'level'>[]; streets: number[]; walls: number[]; queue: number[] }

export function encodeTown(g: Game): string {
  const s = g.s, castle = s.buildings.filter(b => b.type === 'castelo'), up = castle.filter(b => b.built >= 1).length;
  const list = s.buildings.filter(b => b.lot && b.type !== 'camara' && TYPES.includes(b.type)).slice(0, LIMIT.buildings);
  const body = list.map(b => put(TYPES.indexOf(b.type) * 4 + b.lot![2], 2) + put(b.lot![0] + 2048, 2) + put(b.lot![1] + 2048, 2) + put(work(b), 1)).join('');
  const rising = castle.length > up ? Math.round(castle[castle.length - 1].built * 62) + 1 : 0;
  return [put(up, 1) + put(rising, 1) + body, runs(g.streets), runs(s.walls), runs(s.wallQueue)].join('.');
}

/** Lê uma planta que veio de fora; o que não fizer sentido fica de fora. */
export function decodeTown(text: unknown): Town | null {
  if (typeof text !== 'string' || text.length > 4000) return null;
  const parts = text.split('.');
  if (parts.length !== 4 || parts[0].length < 2) return null;
  const at = (s: string, k: number, w: number) => { let n = 0; for (let q = 0; q < w; q++) { const c = ABC.indexOf(s[k + q]); if (c < 0) return NaN; n = n * 64 + c; } return n; };
  const cells = (s: string) => {
    const out: number[] = [];
    for (let k = 0; k + 5 <= s.length && out.length < LIMIT.cells; k += 5) {
      const i = at(s, k, 2) - 2048, j = at(s, k + 2, 2) - 2048, e = at(s, k + 4, 1);
      if (Number.isNaN(i + j + e)) continue;
      for (let q = 0; q <= e % 32; q++) out.push(e >= 32 ? keyOf(i, j + q) : keyOf(i + q, j));
    }
    return out;
  };
  const head = parts[0], buildings: Town['buildings'] = [];
  for (let k = 2; k + 7 <= head.length && buildings.length < LIMIT.buildings; k += 7) {
    const t = at(head, k, 2), i = at(head, k + 2, 2) - 2048, j = at(head, k + 4, 2) - 2048, b = at(head, k + 6, 1), type = TYPES[Math.floor(t / 4)];
    if (!type || type === 'camara' || Number.isNaN(i + j + b)) continue;
    buildings.push({ type, lot: [i, j, t % 4], built: b > 60 ? 1 : b / 61, level: b > 60 && b < 63 ? 64 - b : undefined });
  }
  return { stages: Math.min(3, at(head, 0, 1) || 0), rising: at(head, 1, 1) / 63 || 0, buildings, streets: cells(parts[1]), walls: cells(parts[2]), queue: cells(parts[3]) };
}

/** Os edifícios de uma planta, com o número de cada um sempre igual para o mesmo sítio. */
export function townBuildings(t: Town, grid: Grid, base: number): Building[] {
  const out: Building[] = t.buildings.map(b => {
    const l = grid.lot(b.type, ...b.lot!);
    return { id: base + keyOf(l.i, l.j), type: b.type, x: l.x, z: l.z, rot: l.rot, lot: b.lot, built: b.built, level: b.level, progress: 0, working: b.built >= 1, workers: 1 };
  });
  for (let k = 0; k < Math.min(3, t.stages + (t.rising ? 1 : 0)); k++) out.push({ id: base + 9e7 + k, type: 'castelo', x: 0, z: 0, rot: 0, built: k < t.stages ? 1 : t.rising, progress: 0, working: false, workers: 0 });
  return out;
}
