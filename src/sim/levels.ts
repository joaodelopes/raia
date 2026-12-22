/** Dificuldade: por quanto se multiplica o que no normal é 1. */
export type Level = 'facil' | 'normal' | 'dificil';
export const LEVELS: Level[] = ['facil', 'normal', 'dificil'];
export interface Rules {
  /** Homens e canhões que Castela traz. */
  foe: number;
  /** Ritmo de Castela: de quanto em quanto tempo ataca, cresce e ocupa atalaias. */
  pace: number;
  /** Materiais no armazém ao começar. */
  start: number;
}
export const RULES: Record<Level, Rules> = {
  facil: { foe: 0.65, pace: 0.7, start: 1.5 },
  normal: { foe: 1, pace: 1, start: 1 },
  dificil: { foe: 1.35, pace: 1.3, start: 0.8 }
};
export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
