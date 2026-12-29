import { BALANCE, BUILDINGS, type Resource } from './data';
import type { Building, Game } from './game';

/**
 * O que um edifício está a fazer, para se perceber de fora sem abrir nada: `faz` (a trabalhar), `cheio` (já há que chegue
 * e descansa), `falta` (parado à espera de `r`), `gente` (ninguém lá trabalha) e `parado` (foi o jogador que o parou).
 * `nada`: casas, obras, estragos e tudo o que já se mostra de outra maneira.
 */
export interface Doing { as: 'faz' | 'cheio' | 'falta' | 'gente' | 'parado' | 'nada'; r?: Resource }

const NONE: Doing = { as: 'nada' }, ON: Doing = { as: 'faz' };

export function doing(g: Game, b: Building): Doing {
  const def = BUILDINGS[b.type], camp = def.trains;
  if (b.built < 1 || (!def.boost && !g.cycle(b)) || b.fire || g.havoc.stage(b) > 2 || g.havoc.idle(b) || g.cutOff(b)) return NONE;
  if (b.working) return ON;
  if (b.paused) return { as: 'parado' };
  if (b.workers < def.workers) return { as: 'gente' };
  if (def.boost) return NONE; // o moinho espera pela padaria: vê-se pelas velas
  if (camp) {
    if (!g.room(camp) || g.idle <= 0) return NONE; // cheio, ou à espera de quem queira ser soldado
    if (g.s.stock.pao < BALANCE.recruitBread) return { as: 'falta', r: 'pao' };
  }
  if (g.plenty(b.type)) return { as: 'cheio' };
  const inputs = g.inputs(b), r = inputs && (Object.keys(inputs) as Resource[]).find(q => g.s.stock[q] < inputs[q]!);
  return r ? { as: 'falta', r } : ON;
}

/** Mercadoria que cabe à porta de uma oficina. */
export const HEAP = 6;
/** Segundos parado até se ver que parou, e de quanto em quanto tempo sai uma peça do monte de quem não faz mais. */
const SEEN = 6, LESS = 7;

/**
 * O que se vê de cada edifício ao longo do tempo: o monte à porta cresce uma peça por cada volta de trabalho e míngua
 * quando a oficina para. Não conta para nada: a mercadoria a sério está no armazém.
 */
export class Front {
  heap = 0;
  /** O que se mostra (só muda quando a paragem já dura). */
  now: Doing;
  private still = 0; private drop = 0;

  constructor(first: Doing, private made: boolean) { this.now = first; if (made) this.heap = first.as === 'cheio' ? HEAP : first.as === 'faz' ? 3 : 0; }

  /** `dt`: segundos de jogo; `done`: acabou agora uma volta. Diz se nasceu uma peça. */
  step(dt: number, d: Doing, done: boolean): boolean {
    this.still = d.as === 'faz' ? 0 : this.still + dt;
    if (d.as === 'faz' || d.as === 'parado' || this.still > SEEN) this.now = d;
    if (!this.made) return false;
    if (done) { this.heap = Math.min(HEAP, this.heap + 1); this.drop = 0; return true; }
    if (this.now.as === 'faz' || this.still <= SEEN) return false;
    if ((this.drop += dt) < LESS) return false;
    this.drop = 0;
    const was = this.heap;
    this.heap = Math.max(0, Math.min(HEAP, was + (d.as === 'cheio' ? 1 : -1)));
    return this.heap > was;
  }
}
