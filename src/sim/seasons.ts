import type { BuildingType } from './data';

export type Season = 'primavera' | 'verao' | 'outono' | 'inverno';
/** Tudo o que é afinação das estações: cada valor é por quanto se multiplica o normal, e ao longo do ano dá mais ou menos 1. */
export interface SeasonRules {
  id: Season;
  /** Ritmo de cada oficina (as que não estão aqui trabalham sempre igual). */
  work: Partial<Record<BuildingType, number>>;
  /** Tempo entre chegadas de gente. */
  growth: number;
  /** Pão que a vila come. */
  bread: number;
  /** Pressa de Castela: no inverno os exércitos recolhem a quartéis. */
  threat: number;
}
export const SEASONS: SeasonRules[] = [
  { id: 'primavera', work: { quinta: 1, corticeiro: 0.8, lagar: 0.6, queijaria: 1.7, fumeiro: 0.8, adega: 0.7 }, growth: 0.75, bread: 1, threat: 1.1 },
  { id: 'verao', work: { quinta: 1.6, corticeiro: 1.8, lagar: 0.6, queijaria: 0.9, fumeiro: 0.5, adega: 0.8 }, growth: 1, bread: 0.9, threat: 1.2 },
  { id: 'outono', work: { quinta: 0.9, corticeiro: 0.8, lagar: 1.4, queijaria: 0.7, fumeiro: 1, adega: 1.8 }, growth: 1, bread: 1, threat: 1 },
  { id: 'inverno', work: { quinta: 0.5, corticeiro: 0.6, lagar: 1.4, queijaria: 0.7, fumeiro: 1.7, adega: 0.7 }, growth: 1.25, bread: 1.2, threat: 0.7 }
];
/** Segundos de jogo de cada estação, e os últimos em que a paisagem já vai mudando para a seguinte. */
export const YEAR = { season: 180, turn: 24 };

/** A estação a este tempo de jogo: qual é, quanto falta para a próxima e que parte da mudança já se vê (0 a 1). */
export function seasonAt(time: number, start = 0) {
  const n = Math.floor(time / YEAR.season), left = YEAR.season - (time - n * YEAR.season);
  return { index: (n + start) % 4, left, turn: Math.max(0, 1 - left / YEAR.turn) };
}
