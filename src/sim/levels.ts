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
  /** Estragos de um assalto e do fogo; `raze`: um edifício pode vir abaixo. */
  havoc: number; raze: boolean;
  /** Gente do povo que cai num assalto. */
  toll: number;
}
export const RULES: Record<Level, Rules> = {
  facil: { foe: 0.65, pace: 0.7, start: 1.5, havoc: 0.7, raze: false, toll: 0 },
  normal: { foe: 1, pace: 1, start: 1, havoc: 1, raze: true, toll: 1 },
  dificil: { foe: 1.35, pace: 1.3, start: 0.8, havoc: 1.25, raze: true, toll: 1.6 }
};
export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
