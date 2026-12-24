import type { BuildingType, Stock } from './data';
import type { Task } from './goals';

/**
 * As épocas do jogo. Passa-se à seguinte na Casa da Câmara, com a vila que a época pede e o que as obras custam:
 * vêm edifícios e tropa novos, e Castela muda também.
 */
export interface Era {
  id: 'media' | 'quinhentos' | 'restauracao';
  /** Ano com que a época começa: foral de D. Sancho II; foral novo de D. Manuel; primeiro ataque da Restauração. */
  year: number;
  /** O que a vila tem de ter para lá chegar. */
  need: Task[];
  cost: Partial<Stock>;
  seconds: number;
}
export const ERAS: Era[] = [
  { id: 'media', year: 1226, need: [], cost: {}, seconds: 0 },
  { id: 'quinhentos', year: 1512, need: [{ kind: 'build', type: 'igreja', n: 1 }, { kind: 'settlers', n: 18 }], cost: { pedra: 15, pao: 10, moeda: 20 }, seconds: 40 },
  { id: 'restauracao', year: 1641, need: [{ kind: 'build', type: 'misericordia', n: 1 }, { kind: 'build', type: 'polvorista', n: 1 }, { kind: 'settlers', n: 24 }], cost: { pedra: 25, polvora: 6, moeda: 40 }, seconds: 50 }
];

/** O século a que um ano pertence. */
export const century = (year: number) => Math.ceil(year / 100);

/** O que cada época traz de novo ao menu. */
export const unlocked = (era: number, defs: Record<BuildingType, { era?: number }>) => (Object.keys(defs) as BuildingType[]).filter(t => (defs[t].era ?? 0) === era);
