import type { Finale, Start } from './game';
import type { Goal, Task } from './goals';
import { GOALS } from './goals';
import { MARVAO, type RaiaSites } from './castile';
import type { Stock } from './data';

export type ChapterId = 'marvao' | 'vide' | 'campomaior' | 'elvas';

/**
 * Um capítulo da campanha: uma terra da raia num ano certo, com as suas épocas, os seus objetivos e o que os
 * capítulos já ganhos lhe deixam. Os textos estão em textos-campanha.ts (chaves `<id>.<chave>`), o mapa em maps.ts.
 */
export interface Chapter {
  id: ChapterId;
  year: number;
  /** Quanto costuma durar (minutos de jogo). */
  minutes: number;
  eras: { from: number; to: number; need?: Task[] };
  /** Estação em que começa (0 = primavera). */
  season?: number;
  goals: Goal[];
  start?: Start;
  raia: RaiaSites;
  /** Chega gente mais depressa (multiplica o tempo entre chegadas). */
  growth?: number;
  finale?: Finale;
  /** O que este capítulo, depois de ganho, dá ao armazém dos outros. */
  legacy: Partial<Stock>;
}

const byId = (id: string) => GOALS.find(g => g.id === id)!;
const trades: Goal = { id: 'oficios', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }, { kind: 'build', type: 'casa', n: 2 }], reward: { pao: 8 } };
const bread: Goal = { id: 'pao', tasks: [{ kind: 'build', type: 'quinta', n: 1 }, { kind: 'build', type: 'moinho', n: 1 }, { kind: 'build', type: 'padaria', n: 1 }], reward: { madeira: 12, pedra: 8 } };

/**
 * As vilas de Castela têm nomes verdadeiros do outro lado, mas ficam na beira do mapa, que acaba antes da fronteira.
 * As atalaias estão em cabeços a sério do relevo de cada sítio.
 */
const VIDE: RaiaSites = {
  back: { x: 0.2, z: 1 },
  posts: [
    { id: 'coureleiros', lane: 0, far: false, x: -1066, z: 1563 }, { id: 'meada', lane: 0, far: true, x: -2140, z: 2495 },
    { id: 'paianes', lane: 1, far: false, x: -456, z: 1423 }, { id: 'melrica', lane: 1, far: true, x: 290, z: 2383 },
    { id: 'alcogulo', lane: 2, far: false, x: 114, z: 878 }, { id: 'sobral', lane: 2, far: true, x: 1183, z: 1188 }
  ],
  villages: [
    { id: 'herrera', name: 'Herrera', lane: 0, x: -1654, z: 3970 },
    { id: 'santiago', name: 'Santiago', lane: 1, x: 105, z: 3964 },
    { id: 'carbajo', name: 'Carbajo', lane: 2, x: 1764, z: 2953 }
  ]
};
const CAMPO_MAIOR: RaiaSites = {
  posts: [
    { id: 'enxara', lane: 0, far: false, x: 4035, z: -2094 }, { id: 'xevora', lane: 0, far: true, x: 5172, z: -1454 },
    { id: 'abrilongo', lane: 1, far: false, x: 4305, z: -2930 }, { id: 'retiro', lane: 1, far: true, x: 5257, z: -3045 },
    { id: 'godinha', lane: 2, far: false, x: 4155, z: -4016 }, { id: 'caia', lane: 2, far: true, x: 4420, z: -4483 }
  ],
  villages: [
    { id: 'villar', name: 'Villar del Rey', lane: 0, x: 6457, z: -1340 },
    { id: 'roca', name: 'La Roca', lane: 1, x: 6719, z: -3318 },
    { id: 'montijo', name: 'Montijo', lane: 2, x: 6190, z: -4541 }
  ]
};
const ELVAS: RaiaSites = {
  posts: [
    { id: 'graca', lane: 0, far: false, x: 3630, z: 1595 }, { id: 'bolsa', lane: 0, far: true, x: 5178, z: 2186 },
    { id: 'conceicao', lane: 1, far: false, x: 4569, z: 761 }, { id: 'caia', lane: 1, far: true, x: 6360, z: -148 },
    { id: 'luzia', lane: 2, far: false, fort: true, x: 4223, z: -813 }, { id: 'ajuda', lane: 2, far: true, x: 5184, z: -1828 }
  ],
  villages: [
    { id: 'alburquerque', name: 'Alburquerque', lane: 0, x: 6411, z: 2345 },
    { id: 'talavera', name: 'Talavera', lane: 1, x: 7063, z: -353 },
    { id: 'telena', name: 'Telena', lane: 2, x: 6472, z: -2383 }
  ]
};

export const CHAPTERS: Chapter[] = [
  {
    // A vila nasce num monte vazio, como no jogo livre, e o fim é aguentar o primeiro cerco.
    id: 'marvao', year: 1226, minutes: 40, eras: { from: 0, to: 0 }, raia: MARVAO, legacy: { pedra: 20 }, finale: { men: 16, guns: 0, seconds: 180, warn: 180 },
    goals: [...['materiais', 'casas', 'pao', 'comercio', 'vizinhos', 'defesa', 'atalaia', 'castelo', 'muralhas'].map(byId),
      { id: 'gente', tasks: [{ kind: 'build', type: 'igreja', n: 1 }, { kind: 'settlers', n: 22 }, { kind: 'soldiers', n: 8 }], reward: { pao: 15 } },
      { id: 'cerco', finale: true, tasks: [{ kind: 'lines', n: 1 }] }]
  },
  {
    // Terra de mercadores: chega gente expulsa de Castela, e ganha-se pela feira e pela amizade.
    id: 'vide', year: 1492, season: 1, minutes: 45, eras: { from: 1, to: 1 }, raia: VIDE, growth: 0.65, legacy: { moeda: 25 },
    start: { settlers: 10, soldiers: 2, stock: { madeira: 36, pedra: 28, pao: 24, moeda: 12, polvora: 4 } },
    goals: [
      trades, bread,
      { id: 'familias', tasks: [{ kind: 'build', type: 'casa', n: 5 }, { kind: 'settlers', n: 20 }], reward: { moeda: 12 } },
      { id: 'feira', tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'lagar', n: 1 }, { kind: 'build', type: 'mercado', n: 2 }], reward: { pedra: 14 } },
      { id: 'caridade', tasks: [{ kind: 'build', type: 'igreja', n: 1 }, { kind: 'build', type: 'misericordia', n: 1 }], reward: { madeira: 12 } },
      { id: 'defesa', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'soldiers', n: 6 }], reward: { pedra: 14 } },
      { id: 'muralhas', tasks: [{ kind: 'walled', n: 8 }], reward: { moeda: 15 } },
      { id: 'irmas', tasks: [{ kind: 'friend', n: 55 }, { kind: 'helped', n: 1 }], reward: { pao: 15 } },
      { id: 'mercadores', tasks: [{ kind: 'settlers', n: 28 }, { kind: 'trips', n: 8 }, { kind: 'stock', res: 'moeda', n: 80 }] }
    ]
  },
  {
    // A Restauração: armar a praça, aguentar os canhões e responder do outro lado, como em 1644.
    id: 'campomaior', year: 1640, season: 3, minutes: 50, eras: { from: 1, to: 2, need: [{ kind: 'build', type: 'polvorista', n: 1 }, { kind: 'settlers', n: 18 }] }, raia: CAMPO_MAIOR, legacy: { canhao: 2, polvora: 6 },
    start: { settlers: 12, soldiers: 3, stock: { madeira: 44, pedra: 40, pao: 30, moeda: 24, armas: 3, polvora: 4 } },
    goals: [
      trades, bread,
      { id: 'soldo', tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'mercado', n: 1 }, { kind: 'trips', n: 1 }], reward: { moeda: 15 } },
      { id: 'terco', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'build', type: 'polvorista', n: 1 }, { kind: 'soldiers', n: 7 }], reward: { moeda: 15 } },
      { id: 'cerca', tasks: [{ kind: 'walled', n: 7 }], reward: { pedra: 20 } },
      { id: 'aclamacao', tasks: [{ kind: 'settlers', n: 18 }, { kind: 'era', n: 2 }], reward: { pedra: 25 } },
      { id: 'cosmander', tasks: [{ kind: 'build', type: 'fundicao', n: 1 }, { kind: 'build', type: 'baluarte', n: 2 }, { kind: 'guns', n: 4 }], reward: { polvora: 10 } },
      { id: 'caminhos', tasks: [{ kind: 'posts', n: 2 }, { kind: 'soldiers', n: 14 }], reward: { armas: 6, moeda: 15 } },
      { id: 'montijo', tasks: [{ kind: 'raids', n: 3 }, { kind: 'villages', n: 1 }] }
    ]
  },
  {
    // As Linhas de Elvas: tudo se prepara para um só cerco, o maior de todos.
    id: 'elvas', year: 1658, minutes: 45, eras: { from: 2, to: 2 }, raia: ELVAS, legacy: {},
    start: { settlers: 14, soldiers: 5, stock: { madeira: 60, pedra: 60, pao: 40, moeda: 40, armas: 6, polvora: 8 } },
    finale: { men: 46, guns: 6, seconds: 300, warn: 150, relief: { men: 52, dir: { x: -1, z: -0.1 }, from: 520 } },
    goals: [
      trades,
      { id: 'celeiros', tasks: [{ kind: 'build', type: 'quinta', n: 2 }, { kind: 'build', type: 'moinho', n: 1 }, { kind: 'build', type: 'padaria', n: 2 }], reward: { madeira: 15, pedra: 15 } },
      { id: 'praca', tasks: [{ kind: 'walled', n: 8 }], reward: { moeda: 20 } },
      { id: 'tiro', tasks: [{ kind: 'build', type: 'armeiro', n: 1 }, { kind: 'build', type: 'quartel', n: 1 }, { kind: 'build', type: 'polvorista', n: 1 }, { kind: 'build', type: 'fundicao', n: 1 }, { kind: 'soldiers', n: 10 }], reward: { pedra: 25, moeda: 15 } },
      { id: 'luzia', tasks: [{ kind: 'post', id: 'luzia', n: 1 }], reward: { polvora: 10 } },
      { id: 'estrela', tasks: [{ kind: 'build', type: 'baluarte', n: 3 }, { kind: 'guns', n: 6 }], reward: { pao: 20 } },
      { id: 'mantimentos', tasks: [{ kind: 'settlers', n: 24 }, { kind: 'stock', res: 'pao', n: 70 }, { kind: 'stock', res: 'polvora', n: 20 }, { kind: 'soldiers', n: 18 }] },
      { id: 'linhas', finale: true, tasks: [{ kind: 'lines', n: 1 }] }
    ]
  }
];
export const chapterOf = (id: string) => CHAPTERS.find(c => c.id === id);
/** A primeira época em que cada material serve para alguma coisa (os outros servem sempre). */
const SINCE: Partial<Stock> = { polvora: 1, canhao: 2 };
/** O que os capítulos já ganhos deixam a este, no armazém: em 1226 não há onde usar pólvora. */
export const inherited = (id: ChapterId, done: string[]): Partial<Stock> => {
  const out: Partial<Stock> = {}, last = chapterOf(id)!.eras.to;
  for (const c of CHAPTERS) if (c.id !== id && done.includes(c.id)) for (const [r, n] of Object.entries(c.legacy) as [keyof Stock, number][]) if ((SINCE[r] ?? 0) <= last) out[r] = (out[r] ?? 0) + n;
  return out;
};
