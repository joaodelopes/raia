import type { Game } from './game';

export type ScoreKind = 'vila' | 'comercio' | 'palavra' | 'armas' | 'trofeus';
/** Os troféus: cada um é da vila que tiver mais, e perde-se para quem a passar. `least`: com menos do que isto não é de ninguém. */
export const TROPHIES = [{ id: 'exercito', least: 6 }, { id: 'tesouro', least: 40 }, { id: 'gente', least: 20 }, { id: 'beleza', least: 8 }] as const;
export type TrophyId = (typeof TROPHIES)[number]['id'];
/** Pontos de cada troféu, e quantas vezes mais é preciso ter para o tirar a quem já o tem. */
export const TROPHY = { points: 6, ahead: 1.1 };
/** O máximo que cada caminho dá: para chegar aos 120 é preciso juntar pelo menos três, e uma delas é de armas na mão ou de troféus, que se perdem. */
export const SCORE_CAP: Record<ScoreKind, number> = { vila: 45, comercio: 35, palavra: 25, armas: 45, trofeus: TROPHIES.length * TROPHY.points };
export const SCORE_KINDS = Object.keys(SCORE_CAP) as ScoreKind[];

/** O que esta vila tem de cada coisa que dá troféu, pela ordem deles. */
export const feats = (g: Game): number[] => [g.ranks + (g.rivals?.marching ?? 0), Math.floor(g.s.stock.moeda), g.s.settlers + g.ranks + (g.rivals?.marching ?? 0), g.pride.value];
/** Quantos troféus há neste número (um bit por cada um). */
export const trophies = (held: number) => TROPHIES.filter((_, k) => held & (1 << k));

/** Pontos de uma vila na sala de rivais. */
export function scoreOf(g: Game): Record<ScoreKind, number> & { total: number } {
  const s = g.s, r = s.rivals, T = s.trade, ready = s.buildings.filter(b => b.built >= 1 && b.lot && b.type !== 'camara').length;
  const raw: Record<ScoreKind, number> = {
    vila: (s.settlers + g.ranks + (g.rivals?.marching ?? 0)) * 0.4 + ready * 0.3 + g.count('castelo') * 3 + (g.count('igreja') ? 4 : 0) + (g.walls.sheltered >= 6 ? 6 : 0),
    comercio: T.done * 2 + (r?.deals ?? 0) * 2 + Math.min(8, s.stock.moeda / 10),
    palavra: Math.min(12, T.friend / 8) + T.helped * 3 + Object.values(r?.truces ?? {}).filter(t => t > 0).length,
    armas: Math.min(10, g.ranks / 2) + s.raidsSurvived * 3 + (r?.wins ?? 0) * 6 + (r?.holds ?? 0) * 4,
    trofeus: trophies(r?.held ?? 0).length * TROPHY.points
  };
  const out = { total: 0 } as Record<ScoreKind, number> & { total: number };
  for (const k of SCORE_KINDS) { out[k] = Math.min(SCORE_CAP[k], Math.floor(raw[k])); out.total += out[k]; }
  return out;
}
