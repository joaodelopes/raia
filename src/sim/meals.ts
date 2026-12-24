import { BUILDINGS } from './data';
import type { Building, Game } from './game';

/** Tudo o que é afinação da merenda. */
export const MEAL = {
  seconds: 90,   // tempo de trabalho que uma merenda dura
  pace: 1.5      // quantas vezes mais depressa se trabalha
};

/** A merenda das oficinas: enquanto houver petiscos no armazém, quem trabalha come e rende mais. Ninguém tem de mandar. */
export class Meals {
  constructor(private game: Game) {}

  /** Este edifício tem quem merende? (nos quartéis, na torre e nos enfeites não há oficina, e quem faz os petiscos não os come) */
  serves(b: Building) { const d = BUILDINGS[b.type]; return !!d.outputs && !d.outputs.petiscos && d.workers > 0; }
  /** Quantas vezes mais depressa trabalha esta oficina por causa da merenda. */
  pace(b: Building) { return b.fed ? MEAL.pace : 1; }
  /** Passou tempo de trabalho: acaba-se uma merenda e, se houver mais, começa outra. */
  step(b: Building, dt: number) {
    if (b.fed && (b.fed -= dt) <= 0) delete b.fed;
    if (b.fed || !this.serves(b) || this.game.s.stock.petiscos < 1) return;
    this.game.s.stock.petiscos--;
    b.fed = MEAL.seconds;
  }
}
