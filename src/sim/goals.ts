import type { Game } from './game';
import type { BuildingType, Resource, Stock } from './data';

/** Uma tarefa de um objetivo: construir, juntar, ter gente, ter soldados, muralhar ou repelir incursões. */
export type Task =
  | { kind: 'build'; type: BuildingType; n: number }
  | { kind: 'stock'; res: Resource; n: number }
  | { kind: 'settlers' | 'soldiers' | 'raids' | 'walled'; n: number };

export interface Goal { id: string; tasks: Task[]; reward?: Partial<Stock> }

/** O caminho de Marvão: de uma Casa da Câmara num monte vazio até à vila muralhada. Os textos estão em i18n (g_<id>). */
export const GOALS: Goal[] = [
  { id: 'materiais', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }], reward: { madeira: 6 } },
  { id: 'casas', tasks: [{ kind: 'build', type: 'casa', n: 2 }, { kind: 'settlers', n: 11 }], reward: { pao: 10 } },
  { id: 'pao', tasks: [{ kind: 'build', type: 'quinta', n: 1 }, { kind: 'build', type: 'moinho', n: 1 }, { kind: 'build', type: 'padaria', n: 1 }], reward: { madeira: 10, pedra: 8 } },
  { id: 'comercio', tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'mercado', n: 1 }, { kind: 'stock', res: 'moeda', n: 15 }], reward: { pedra: 10 } },
  { id: 'defesa', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'soldiers', n: 5 }], reward: { madeira: 10, pedra: 10 } },
  { id: 'castelo', tasks: [{ kind: 'build', type: 'castelo', n: 3 }], reward: { pedra: 15 } },
  { id: 'muralhas', tasks: [{ kind: 'walled', n: 6 }], reward: { moeda: 20 } },
  { id: 'vila', tasks: [{ kind: 'build', type: 'igreja', n: 1 }, { kind: 'settlers', n: 24 }, { kind: 'raids', n: 2 }] }
];

/** Quanto já se fez de uma tarefa (sem passar do pedido). */
export function taskProgress(t: Task, g: Game): number {
  const v = t.kind === 'build' ? g.count(t.type) : t.kind === 'stock' ? Math.floor(g.s.stock[t.res])
    : t.kind === 'settlers' ? g.s.settlers : t.kind === 'walled' ? g.walls.sheltered : t.kind === 'soldiers' ? g.s.soldiers : g.s.raidsSurvived;
  return Math.min(t.n, v);
}
export const goalDone = (goal: Goal, g: Game) => goal.tasks.every(t => taskProgress(t, g) >= t.n);
