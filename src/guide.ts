import { GUIDE, type StepId } from './sim/guide';
import { store } from './store';

const KEY = 'raia.guia', DONE = 'feito';

/** O guia é de quem joga, não da partida: feito uma vez, não volta sozinho. Guarda-se o passo, para continuar depois de fechar o jogo. */
export const guideDone = () => store.get(KEY) === DONE;
/** Passo em que se ficou a meio, ou null se não há guia a decorrer. */
export const guideAt = (): number | null => { const i = GUIDE.findIndex(s => s.id === store.get(KEY)); return i < 0 ? null : i; };
export const keepGuide = (id: StepId | null) => store.set(KEY, id ?? DONE);
