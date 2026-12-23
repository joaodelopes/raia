import type { Stock } from './data';

/** Os três tipos de tropa. Os nomes mudam com a época: lanceiros e depois piqueiros, besteiros e depois arcabuzeiros e mosqueteiros. */
export type Corps = 'lanca' | 'besta' | 'cavalo';
export const CORPS: Corps[] = ['lanca', 'besta', 'cavalo'];
/** Quantos de cada um: homens, ou partes de um todo (a somar 1) quando se fala de quem vem. */
export type Mix = Record<Corps, number>;

/** Quem cada um leva de vencida: a lança para o cavalo, o cavalo alcança a besta, a besta fura a lança. */
export const BEATS: Record<Corps, Corps> = { lanca: 'cavalo', cavalo: 'besta', besta: 'lanca' };
export const BEATEN: Record<Corps, Corps> = { cavalo: 'lanca', besta: 'cavalo', lanca: 'besta' };

/** Tudo o que é afinação dos tipos de tropa. */
export const CLASH = {
  edge: 0.45,                                      // o que cada homem ganha (ou perde) contra um inimigo só do tipo que ele vence (ou que o vence)
  place: {
    wall: { lanca: 1, besta: 1.25, cavalo: 0.85 }, // a defender uma muralha
    field: { lanca: 1, besta: 1, cavalo: 1.2 }     // em campo aberto
  },
  main: 0.65, second: 0.25                         // que parte de uma incursão é do tipo principal, e do segundo
};
export type Place = keyof typeof CLASH.place;

/** O que custa treinar um homem de cada tipo, quanto demora e a partir de que nível do quartel. */
export interface Drill { cost: Partial<Stock>; seconds: number; level?: number }
export const DRILL: Record<Corps, Drill> = {
  lanca: { cost: { pao: 1, armas: 1, moeda: 2 }, seconds: 15 },
  besta: { cost: { pao: 1, armas: 1, madeira: 3, moeda: 3 }, seconds: 18 },
  cavalo: { cost: { pao: 3, armas: 1, moeda: 5 }, seconds: 24, level: 2 }
};

/** Quanto vale um homem deste tipo contra estes inimigos, neste sítio (1 = o normal). */
export const worth = (k: Corps, foe?: Mix, place?: Place) => (1 + (foe ? CLASH.edge * (foe[BEATS[k]] - foe[BEATEN[k]]) : 0)) * (place ? CLASH.place[place][k] : 1);

/** Um número ao acaso (0..1) que é sempre o mesmo para o mesmo par. */
const dice = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32; };
/**
 * De que gente é feita a incursão `n`, para se poder saber de antemão. A primeira é só de lanceiros; depois, em cada
 * três seguidas, há uma de cada tipo, por uma ordem que muda. Num cerco vêm os três, e poucos cavalos.
 */
export function levyMix(salt: number, n: number, siege = false): Mix {
  if (siege) return dice(salt, n + 500) < 0.5 ? { lanca: 0.55, besta: 0.35, cavalo: 0.1 } : { lanca: 0.35, besta: 0.55, cavalo: 0.1 };
  if (n < 1) return { lanca: 1, besta: 0, cavalo: 0 };
  const round = Math.floor((n - 1) / 3), left = [...CORPS], order: Corps[] = [];
  for (let k = 0; k < 3; k++) order.push(left.splice(Math.floor(dice(salt + 7 * round, k) * left.length), 1)[0]);
  const main = order[(n - 1) % 3], other = CORPS.filter(k => k !== main), swap = dice(salt, n + 90) < 0.5, out: Mix = { lanca: 0, besta: 0, cavalo: 0 };
  out[main] = CLASH.main; out[other[swap ? 0 : 1]] = CLASH.second; out[other[swap ? 1 : 0]] = 1 - CLASH.main - CLASH.second;
  return out;
}
/** O tipo que mais há. */
export const mainOf = (m: Mix) => CORPS.reduce((a, b) => (m[b] > m[a] ? b : a));
/** O melhor tipo para lhes fazer frente. */
export const answerTo = (m: Mix) => CORPS.reduce((a, b) => (worth(b, m) > worth(a, m) ? b : a));
/** Partes em homens inteiros, sem que falte nem sobre nenhum. */
export function headcount(m: Mix, n: number): Mix {
  const total = CORPS.reduce((s, k) => s + m[k], 0) || 1, out: Mix = { lanca: 0, besta: 0, cavalo: 0 };
  const rest = CORPS.map(k => { const v = (m[k] / total) * n; out[k] = Math.floor(v); return [k, v - out[k]] as const; }).sort((a, b) => b[1] - a[1]);
  let left = Math.round(n) - CORPS.reduce((s, k) => s + out[k], 0);
  for (const [k] of rest) if (left-- > 0) out[k]++;
  return out;
}
