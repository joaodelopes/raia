/**
 * O dia da vila: manhã, tarde, entardecer dourado e uma noite curta e clara, sempre legível. Só muda o que se vê
 * (a luz, as janelas acesas, a fogueira do largo e o que a gente faz); as regras do jogo não o conhecem.
 */
export const DAY = {
  /** Segundos de jogo de um dia inteiro. */
  len: 300,
  /** Quando começa a dourar, quando já é noite, quando acaba e quando já é dia outra vez. */
  gold: 196, night: 236, dawn: 276
};

/** O que se vê a esta hora. */
export interface Hour {
  /** 0 de dia, 1 de noite fechada. */
  night: number;
  /** Luz dourada do fim da tarde e do nascer do dia, de 0 a 1. */
  gold: number;
  /** Para que lado está o sol, de −1 (manhã) a 1 (tarde); de noite a lua volta para trás. */
  swing: number;
  /** Altura do sol, de 0 (rasante) a 1 (meio-dia). */
  high: number;
  /** Neblina no fundo dos vales, de 0 a 1: junta-se antes de o sol nascer e desfaz-se pela manhã. */
  mist: number;
}

const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A hora do dia a este tempo de jogo. O jogo começa de manhã. */
export function hourAt(time: number): Hour {
  const t = ((time % DAY.len) + DAY.len) % DAY.len, { gold, night, dawn, len } = DAY;
  const dark = step(gold + 22, night, t) * (1 - step(dawn - 12, dawn + 8, t));
  const dusk = step(gold - 12, gold + 18, t) * (1 - step(night - 14, night + 2, t)), early = step(dawn - 8, dawn + 8, t) * (1 - step(len - 10, len, t)) * 0.7;
  const swing = t < night ? -1 + (2 * t) / night : 1 - 2 * step(night, len, t);
  const noon = Math.sin((Math.PI * (t + 40)) / (night + 50)), noon0 = Math.sin((Math.PI * (night + 40)) / (night + 50));
  return { night: dark, gold: Math.max(dusk, early), swing, high: t < night ? noon : noon0 + (0.42 - noon0) * step(night, dawn, t), mist: t < night ? 1 - step(26, 84, t) : step(dawn - 22, dawn + 4, t) };
}

/** A hora que se está a ver, lida pelos materiais das casas e por quem se inscrever em `onHour`. */
export const hour: Hour = { night: 0, gold: 0, swing: -0.5, high: 0.8, mist: 0 };
const heard: (() => void)[] = [];
export const onHour = (f: () => void) => { heard.push(f); f(); };

/** Põe a paisagem a esta hora (só avisa quando a diferença já se nota). */
export function showHour(time: number) {
  const n = hourAt(time);
  if (Math.abs(n.night - hour.night) + Math.abs(n.gold - hour.gold) + Math.abs(n.swing - hour.swing) + Math.abs(n.high - hour.high) + Math.abs(n.mist - hour.mist) < 0.002) return;
  Object.assign(hour, n);
  for (const f of heard) f();
}
