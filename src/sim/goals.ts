import type { Game } from './game';
import type { BuildingType, Resource, Stock } from './data';
import type { Corps } from './corps';
import { ERAS } from './eras';

export type PathId = 'guerra' | 'comercio' | 'diplomacia';

/** Uma tarefa de um objetivo: construir, juntar, ter gente, ter soldados, muralhar, repelir incursões, mandar récuas, fazer amigos, ter atalaias, mudar de época… */
export type Task =
  | { kind: 'build'; type: BuildingType; n: number }
  | { kind: 'stock'; res: Resource; n: number }
  | { kind: 'post'; id: string; n: number }
  | { kind: 'corps'; corps: Corps; n: number }
  | { kind: 'settlers' | 'soldiers' | 'raids' | 'walled' | 'trips' | 'friend' | 'helped' | 'posts' | 'villages' | 'era' | 'guns' | 'sieges' | 'lines' | 'charter' | 'fed' | 'boons' | 'captains'; n: number };

/** Uma maneira de chegar ao fim: pelas armas, pela moeda ou pela palavra. */
export interface Path { id: PathId; tasks: Task[] }
/**
 * `paths`: além das tarefas, basta cumprir um destes caminhos. `solo`: só a sós com Castela, não na sala.
 * `charter`: só nas partidas com privilégios. `via`: as tarefas são as do caminho que se escolheu nessa época.
 * `since`: apareceu nesta versão do jogo (quem tem um jogo gravado de antes não volta atrás por causa dele).
 * `finale`: enquanto for o objetivo em curso, vem o grande cerco com que o capítulo acaba (Ground.finale).
 */
export interface Goal { id: string; tasks: Task[]; paths?: Path[]; reward?: Partial<Stock>; solo?: boolean; finale?: boolean; charter?: boolean; since?: number; via?: { era: number; tasks: Record<PathId, Task[]> } }

const toEra = (n: number): Task[] => [...ERAS[n].need, { kind: 'era', n }];

/** O caminho de Marvão: de uma Casa da Câmara num monte vazio até à praça-forte da Restauração. Os textos estão em i18n (g_<id>). */
export const GOALS: Goal[] = [
  { id: 'materiais', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }], reward: { madeira: 6 } },
  { id: 'casas', tasks: [{ kind: 'build', type: 'casa', n: 2 }, { kind: 'settlers', n: 11 }], reward: { pao: 10 } },
  { id: 'pao', tasks: [{ kind: 'build', type: 'quinta', n: 1 }, { kind: 'build', type: 'moinho', n: 1 }, { kind: 'build', type: 'padaria', n: 1 }], reward: { madeira: 10, pedra: 8 } },
  { id: 'carta', solo: true, charter: true, tasks: [{ kind: 'charter', n: 1 }], reward: { madeira: 6, pedra: 6 } },
  { id: 'comercio', tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'mercado', n: 1 }, { kind: 'stock', res: 'moeda', n: 15 }], reward: { pedra: 10 } },
  { id: 'vizinhos', tasks: [{ kind: 'trips', n: 1 }], reward: { moeda: 10 } },
  { id: 'defesa', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'soldiers', n: 5 }], reward: { madeira: 10, pedra: 10 } },
  { id: 'atalaia', solo: true, tasks: [{ kind: 'posts', n: 1 }], reward: { pedra: 10, moeda: 8 } },
  { id: 'via0', solo: true, charter: true, tasks: [], reward: { madeira: 8, pedra: 10 }, via: { era: 0, tasks: {
    comercio: [{ kind: 'build', type: 'estalagem', n: 1 }, { kind: 'trips', n: 3 }],
    guerra: [{ kind: 'build', type: 'comenda', n: 1 }, { kind: 'corps', corps: 'cavalo', n: 2 }],
    diplomacia: [{ kind: 'build', type: 'paco', n: 1 }, { kind: 'friend', n: 35 }]
  } } },
  { id: 'merenda', since: 9, tasks: [{ kind: 'fed', n: 2 }], reward: { queijo: 4, enchidos: 4, vinho: 4 } },
  { id: 'castelo', tasks: [{ kind: 'build', type: 'castelo', n: 3 }], reward: { pedra: 15 } },
  { id: 'bonita', since: 9, tasks: [{ kind: 'boons', n: 1 }], reward: { madeira: 10 } },
  { id: 'muralhas', tasks: [{ kind: 'walled', n: 6 }], reward: { moeda: 20 } },
  { id: 'capitao', since: 9, tasks: [{ kind: 'captains', n: 1 }], reward: { armas: 4 } },
  // Século XVI
  { id: 'foral', solo: true, tasks: toEra(1), reward: { madeira: 12 } },
  { id: 'merce', solo: true, charter: true, tasks: [{ kind: 'charter', n: 2 }], reward: { moeda: 8 } },
  { id: 'lagar', solo: true, tasks: [{ kind: 'build', type: 'lagar', n: 1 }, { kind: 'build', type: 'misericordia', n: 1 }, { kind: 'trips', n: 3 }], reward: { moeda: 12 } },
  { id: 'polvora', solo: true, tasks: [{ kind: 'build', type: 'polvorista', n: 1 }, { kind: 'stock', res: 'polvora', n: 6 }, { kind: 'soldiers', n: 8 }], reward: { armas: 4 } },
  { id: 'via1', solo: true, charter: true, tasks: [], reward: { moeda: 10, pedra: 10 }, via: { era: 1, tasks: {
    comercio: [{ kind: 'trips', n: 6 }, { kind: 'stock', res: 'moeda', n: 45 }],
    guerra: [{ kind: 'posts', n: 2 }, { kind: 'soldiers', n: 10 }],
    diplomacia: [{ kind: 'friend', n: 60 }, { kind: 'helped', n: 1 }]
  } } },
  // Século XVII
  { id: 'restauracao', solo: true, tasks: toEra(2), reward: { pedra: 20 } },
  { id: 'cortes', solo: true, charter: true, tasks: [{ kind: 'charter', n: 3 }], reward: { polvora: 4 } },
  { id: 'baluartes', solo: true, tasks: [{ kind: 'build', type: 'baluarte', n: 2 }, { kind: 'guns', n: 2 }], reward: { polvora: 10 } },
  { id: 'praca', solo: true, tasks: [{ kind: 'settlers', n: 32 }], paths: [
    { id: 'guerra', tasks: [{ kind: 'raids', n: 5 }, { kind: 'villages', n: 1 }] },
    { id: 'comercio', tasks: [{ kind: 'trips', n: 14 }, { kind: 'stock', res: 'moeda', n: 90 }] },
    { id: 'diplomacia', tasks: [{ kind: 'friend', n: 95 }, { kind: 'helped', n: 4 }] }
  ] }
];

/** Os objetivos de Marvão antes de haver privilégios, para se saber onde ia um jogo gravado nessa altura. */
export const GOALS_V7 = GOALS.filter(g => !g.charter && !g.since).map(g => g.id);
/** Os objetivos à medida dos privilégios escolhidos (`path`: o caminho que se seguiu em cada época). */
export const follow = (list: Goal[], path: (era: number) => PathId | undefined): Goal[] =>
  list.map(g => { const p = g.via && path(g.via.era); return p ? { ...g, id: `${g.id}_${p}`, tasks: g.via!.tasks[p] } : g; });

/** Quanto já se fez de uma tarefa (sem passar do pedido). */
export function taskProgress(t: Task, g: Game): number {
  const v = t.kind === 'build' ? g.count(t.type) : t.kind === 'stock' ? Math.floor(g.s.stock[t.res])
    : t.kind === 'settlers' ? g.s.settlers : t.kind === 'walled' ? g.walls.sheltered : t.kind === 'soldiers' ? g.ranks + (g.castile?.away ?? 0)
    : t.kind === 'posts' ? g.castile?.held('nossa').length ?? 0 : t.kind === 'villages' ? g.castile?.conquered.length ?? 0
    : t.kind === 'post' ? Number(g.castile?.held('nossa').some(p => p.id === t.id) ?? false)
    : t.kind === 'charter' ? g.charters.mine.length : t.kind === 'corps' ? g.enlisted(t.corps)
    : t.kind === 'fed' ? g.s.buildings.filter(b => b.fed).length : t.kind === 'boons' ? g.pride.mine.length : t.kind === 'captains' ? g.bands.captains.length
    : t.kind === 'era' ? g.era : t.kind === 'guns' ? g.guns : t.kind === 'sieges' ? g.castile?.s.held ?? 0 : t.kind === 'lines' ? Number(!!g.s.last?.won)
    : t.kind === 'trips' ? g.s.trade.done : t.kind === 'friend' ? Math.floor(g.s.trade.friend) : t.kind === 'helped' ? g.s.trade.helped : g.s.raidsSurvived;
  return Math.min(t.n, v);
}
export const pathDone = (p: Path, g: Game) => p.tasks.every(t => taskProgress(t, g) >= t.n);
export const goalDone = (goal: Goal, g: Game) => goal.tasks.every(t => taskProgress(t, g) >= t.n) && (!goal.paths || goal.paths.some(p => pathDone(p, g)));
