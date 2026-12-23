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
  /** A sós: homens a mais por cada minuto de jogo, quanto custa cada derrota à Resistência da vila, o descanso do começo e quantas vezes mais a miúdo atacam. */
  rise: number; fall: number; rest: number; tempo: number;
}
export const RULES: Record<Level, Rules> = {
  facil: { foe: 0.65, pace: 0.7, start: 1.5, havoc: 0.7, raze: false, toll: 0, rise: 0.2, fall: 0.5, rest: 1, tempo: 1.1 },
  normal: { foe: 1, pace: 1, start: 1, havoc: 1, raze: true, toll: 1, rise: 0.45, fall: 1, rest: 0.8, tempo: 1.3 },
  dificil: { foe: 1.25, pace: 1.25, start: 0.8, havoc: 1.25, raze: true, toll: 1.6, rise: 0.55, fall: 1.1, rest: 0.75, tempo: 1.3 }
};
export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
