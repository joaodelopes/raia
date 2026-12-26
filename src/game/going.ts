import type { ChapterId } from '../sim/chapters';

/** Onde se jogou: a sós em Marvão, numa partida rápida, contra o computador, na sala, ou num capítulo da campanha. */
export type Where = 'solo' | 'rapida' | 'mesa' | 'sala' | `cap:${ChapterId}`;
/** Onde se jogou pela última vez (o que o botão "Jogar" continua). */
export const LAST_KEY = 'raia.ultima';

/**
 * Que partida continua o botão "Jogar", de entre as que ficaram a meio: primeiro a sala, que tem gente à espera e um
 * relógio a andar, depois a última em que se jogou e, se essa já acabou, a primeira das outras. Nenhuma: começa-se em Marvão.
 */
export function resumes(open: readonly Where[], last: string | null): Where | null {
  if (open.includes('sala')) return 'sala';
  return open.find(w => w === last) ?? open[0] ?? null;
}
