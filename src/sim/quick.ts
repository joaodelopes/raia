import { emptyStock, type Stock } from './data';
import type { Ground } from './game';
import { GOALS, type Goal } from './goals';

/** Onde fica gravada. */
export const QUICK_KEY = 'raia.rapida.v1';
/** Por este nome se conhece a partida rápida nas gravações e nos textos próprios (chaves `rapida.<chave>`, em textos-rapida.ts). */
export const QUICK_ID = 'rapida';
const byId = (id: string) => GOALS.find(g => g.id === id)!;
const stock: Stock = { ...emptyStock(), madeira: 70, pedra: 60, pao: 36, moeda: 24 };

const goals: Goal[] = [
  { id: 'oficios', tasks: [{ kind: 'build', type: 'lenhador', n: 1 }, { kind: 'build', type: 'pedreira', n: 1 }, { kind: 'build', type: 'casa', n: 2 }], reward: { pao: 8 } },
  { ...byId('pao'), reward: { madeira: 14, pedra: 12 } },
  { ...byId('comercio'), tasks: [{ kind: 'build', type: 'corticeiro', n: 1 }, { kind: 'build', type: 'mercado', n: 1 }], reward: { pedra: 14, moeda: 12 } },
  { ...byId('defesa'), reward: { madeira: 14, pedra: 20 } },
  { ...byId('muralhas'), reward: { pedra: 16, moeda: 20 } },
  { id: 'restauracao', solo: true, tasks: [{ kind: 'build', type: 'polvorista', n: 1 }, { kind: 'settlers', n: 16 }, { kind: 'era', n: 2 }], reward: { madeira: 16, pedra: 20, moeda: 20, canhao: 2 } },
  { id: 'praca', solo: true, tasks: [], paths: [
    { id: 'guerra', tasks: [{ kind: 'villages', n: 1 }] },
    { id: 'comercio', tasks: [{ kind: 'trips', n: 2 }, { kind: 'stock', res: 'moeda', n: 40 }] },
    { id: 'diplomacia', tasks: [{ kind: 'friend', n: 35 }, { kind: 'helped', n: 1 }] }
  ] }
];

/**
 * A partida rápida, de 15 a 20 minutos: Marvão do foral novo à guerra da Restauração. As regras são as de sempre; muda só
 * por onde se começa (mais gente e o armazém composto), quantos objetivos há e quanto pede o último.
 */
export const QUICK = {
  /** Entre quantos minutos costuma durar. */
  minutes: [15, 20] as const,
  eras: { from: 1, to: 2, need: [{ kind: 'build', type: 'polvorista', n: 1 }, { kind: 'settlers', n: 16 }] },
  start: { settlers: 14, soldiers: 4, stock },
  growth: 0.5,
  goals
} satisfies Pick<Ground, 'eras' | 'start' | 'growth' | 'goals'> & { minutes: readonly [number, number] };
