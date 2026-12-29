import { CHAPTERS, type ChapterId } from './sim/chapters';
import { store } from './store';

const KEY = 'raia.campanha';
/** Onde fica gravada a partida de um capítulo (cada um tem a sua). */
export const chapterSave = (id: ChapterId) => `raia.cap.${id}`;
/** Capítulos já ganhos e em quantos minutos (o melhor tempo). */
export function won(): Partial<Record<ChapterId, number>> {
  try { return JSON.parse(store.get(KEY) ?? '{}'); } catch { return {}; }
}
export const wonList = () => Object.keys(won()) as ChapterId[];
export function markWon(id: ChapterId, minutes: number) {
  const l = won();
  store.set(KEY, JSON.stringify({ ...l, [id]: Math.min(l[id] ?? Infinity, Math.max(1, Math.round(minutes))) }));
}
/** O capítulo que vem a seguir: o primeiro ainda por ganhar depois deste ou, dando a volta, o primeiro que falte. */
export function nextChapter(id: ChapterId) {
  const done = wonList(), k = CHAPTERS.findIndex(c => c.id === id);
  return [...CHAPTERS.slice(k + 1), ...CHAPTERS.slice(0, k)].find(c => !done.includes(c.id));
}
