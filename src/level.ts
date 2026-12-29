import { LEVELS, isLevel, type Level } from './sim/levels';
import type { ChapterId } from './sim/chapters';
import { store } from './store';

const KEY = 'raia.nivel', WON = 'raia.campanha.nivel';
const asked = new URLSearchParams(location.search).get('nivel');

/** A dificuldade é de quem joga, não da partida: vale para o jogo livre e para a campanha, e muda-se a qualquer altura. */
export const level = (): Level => { const v = asked ?? store.get(KEY); return isLevel(v) ? v : 'normal'; };
export const setLevel = (v: Level) => store.set(KEY, v);

/** O nível mais alto em que cada capítulo já foi ganho. */
export function wonLevels(): Partial<Record<ChapterId, Level>> {
  try { return JSON.parse(store.get(WON) ?? '{}'); } catch { return {}; }
}
export function markLevel(id: ChapterId, v: Level) {
  const l = wonLevels();
  if (LEVELS.indexOf(v) > LEVELS.indexOf(l[id]!)) store.set(WON, JSON.stringify({ ...l, [id]: v }));
}
