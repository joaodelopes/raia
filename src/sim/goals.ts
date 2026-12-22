import type { Game } from './game';
import type { BuildingType, Resource, Stock } from './data';
import { ERAS } from './eras';

/** Uma tarefa de um objetivo: construir, juntar, ter gente, ter soldados, muralhar, repelir incursões, mandar récuas, fazer amigos, ter atalaias, mudar de época… */
export type Task =
  | { kind: 'build'; type: BuildingType; n: number }
  | { kind: 'stock'; res: Resource; n: number }
  | { kind: 'post'; id: string; n: number }
  | { kind: 'settlers' | 'soldiers' | 'raids' | 'walled' | 'trips' | 'friend' | 'helped' | 'posts' | 'villages' | 'era' | 'guns' | 'sieges' | 'lines'; n: number };

/** Uma maneira de chegar ao fim: pelas armas, pela moeda ou pela palavra. */
export interface Path { id: 'guerra' | 'comercio' | 'diplomacia'; tasks: Task[] }
/**
 * `paths`: além das tarefas, basta cumprir um destes caminhos. `solo`: só a sós com Castela, não na sala.
 * `finale`: enquanto for o objetivo em curso, vem o grande cerco com que o capítulo acaba (Ground.finale).
 */
export interface Goal { id: string; tasks: Task[]; paths?: Path[]; reward?: Partial<Stock>; solo?: boolean; finale?: boolean }

const toEra = (n: number): Task[] => [...ERAS[n].need, { kind: 'era', n }];

/** O caminho de Marvão: de uma Casa da Câmara num monte vazio até à praça-forte da Restauração. Os textos estão em i18n (g_<id>). */
export const GOALS: Goal[] = [
  { id: 'materiais', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }], reward: { madeira: 6 } },
  { id: 'casas', tasks: [{ kind: 'build', type: 'casa', n: 2 }, { kind: 'settlers', n: 11 }], reward: { pao: 10 } },
  { id: 'pao', tasks: [{ kind: 'build', type: 'quinta', n: 1 }, { kind: 'build', type: 'moinho', n: 1 }, { kind: 'build', type: 'padaria', n: 1 }], reward: { madeira: 10, pedra: 8 } },
  { id: 'comercio', tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'mercado', n: 1 }, { kind: 'stock', res: 'moeda', n: 15 }], reward: { pedra: 10 } },
  { id: 'vizinhos', tasks: [{ kind: 'trips', n: 1 }], reward: { moeda: 10 } },
  { id: 'defesa', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'soldiers', n: 5 }], reward: { madeira: 10, pedra: 10 } },
  { id: 'atalaia', solo: true, tasks: [{ kind: 'posts', n: 1 }], reward: { pedra: 10, moeda: 8 } },
  { id: 'castelo', tasks: [{ kind: 'build', type: 'castelo', n: 3 }], reward: { pedra: 15 } },
  { id: 'muralhas', tasks: [{ kind: 'walled', n: 6 }], reward: { moeda: 20 } },
  // Século XVI
  { id: 'foral', solo: true, tasks: toEra(1), reward: { madeira: 12 } },
  { id: 'lagar', solo: true, tasks: [{ kind: 'build', type: 'lagar', n: 1 }, { kind: 'build', type: 'misericordia', n: 1 }, { kind: 'trips', n: 3 }], reward: { moeda: 12 } },
  { id: 'polvora', solo: true, tasks: [{ kind: 'build', type: 'polvorista', n: 1 }, { kind: 'stock', res: 'polvora', n: 6 }, { kind: 'soldiers', n: 8 }], reward: { armas: 4 } },
  // Século XVII
  { id: 'restauracao', solo: true, tasks: toEra(2), reward: { pedra: 20 } },
  { id: 'baluartes', solo: true, tasks: [{ kind: 'build', type: 'baluarte', n: 2 }, { kind: 'guns', n: 2 }], reward: { polvora: 10 } },
  { id: 'praca', solo: true, tasks: [{ kind: 'settlers', n: 32 }], paths: [
    { id: 'guerra', tasks: [{ kind: 'raids', n: 5 }, { kind: 'villages', n: 1 }] },
    { id: 'comercio', tasks: [{ kind: 'trips', n: 14 }, { kind: 'stock', res: 'moeda', n: 90 }] },
    { id: 'diplomacia', tasks: [{ kind: 'friend', n: 95 }, { kind: 'helped', n: 4 }] }
  ] }
];

/** Quanto já se fez de uma tarefa (sem passar do pedido). */
export function taskProgress(t: Task, g: Game): number {
  const v = t.kind === 'build' ? g.count(t.type) : t.kind === 'stock' ? Math.floor(g.s.stock[t.res])
    : t.kind === 'settlers' ? g.s.settlers : t.kind === 'walled' ? g.walls.sheltered : t.kind === 'soldiers' ? g.s.soldiers + (g.castile?.away ?? 0)
    : t.kind === 'posts' ? g.castile?.held('nossa').length ?? 0 : t.kind === 'villages' ? g.castile?.conquered.length ?? 0
    : t.kind === 'post' ? Number(g.castile?.held('nossa').some(p => p.id === t.id) ?? false)
    : t.kind === 'era' ? g.era : t.kind === 'guns' ? g.guns : t.kind === 'sieges' ? g.castile?.s.held ?? 0 : t.kind === 'lines' ? Number(!!g.s.last?.won)
    : t.kind === 'trips' ? g.s.trade.done : t.kind === 'friend' ? Math.floor(g.s.trade.friend) : t.kind === 'helped' ? g.s.trade.helped : g.s.raidsSurvived;
  return Math.min(t.n, v);
}
export const pathDone = (p: Path, g: Game) => p.tasks.every(t => taskProgress(t, g) >= t.n);
export const goalDone = (goal: Goal, g: Game) => goal.tasks.every(t => taskProgress(t, g) >= t.n) && (!goal.paths || goal.paths.some(p => pathDone(p, g)));
