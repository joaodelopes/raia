import type { Game } from './game';

export type ScoreKind = 'vila' | 'comercio' | 'palavra' | 'armas';
/** O máximo que cada caminho dá: para chegar aos 100 é preciso juntar pelo menos três. */
export const SCORE_CAP: Record<ScoreKind, number> = { vila: 45, comercio: 35, palavra: 25, armas: 45 };
export const SCORE_KINDS = Object.keys(SCORE_CAP) as ScoreKind[];

/** Pontos de uma vila na sala de rivais. */
export function scoreOf(g: Game): Record<ScoreKind, number> & { total: number } {
  const s = g.s, r = s.rivals, T = s.trade, ready = s.buildings.filter(b => b.built >= 1 && b.lot && b.type !== 'camara').length;
  const raw: Record<ScoreKind, number> = {
    vila: (s.settlers + s.soldiers + (g.rivals?.marching ?? 0)) * 0.5 + ready * 0.5 + g.count('castelo') * 3 + (g.count('igreja') ? 4 : 0) + (g.walls.sheltered >= 6 ? 6 : 0),
    comercio: T.done * 2 + (r?.deals ?? 0) * 2 + Math.min(8, s.stock.moeda / 10),
    palavra: Math.min(12, T.friend / 8) + T.helped * 3 + Object.values(r?.truces ?? {}).filter(t => t > 0).length,
    armas: Math.min(10, s.soldiers / 2) + s.raidsSurvived * 3 + (r?.wins ?? 0) * 6 + (r?.holds ?? 0) * 4
  };
  const out = { total: 0 } as Record<ScoreKind, number> & { total: number };
  for (const k of SCORE_KINDS) { out[k] = Math.min(SCORE_CAP[k], Math.floor(raw[k])); out.total += out[k]; }
  return out;
}
