import { BALANCE, BUILDINGS, type Resource } from './data';
import type { Building, Game } from './game';

/** O que se dá de merenda a uma oficina: pão, ou petiscos (do que houver mais: queijo, enchidos ou vinho). */
export type Meal = 'pao' | 'petisco';
export const MEALS: Meal[] = ['pao', 'petisco'];
export const TREATS: Resource[] = ['queijo', 'enchidos', 'vinho'];

/** Tudo o que é afinação da merenda. */
export const MEAL = {
  seconds: 60,                                    // tempo de trabalho que uma merenda dura
  pace: { pao: 1.5, petisco: 2 } as Record<Meal, number>, // quantas vezes mais depressa se trabalha
  minutes: 1.5                                    // o pão da gente para estes minutos fica sempre guardado
};

/** A merenda das oficinas: comida que se gasta para trabalhar mais depressa, só onde o jogador quiser. */
export class Meals {
  constructor(private game: Game) {}

  /** Este edifício tem quem merende? (nos quartéis, na torre e nos enfeites não há oficina) */
  serves(b: Building) { const d = BUILDINGS[b.type]; return !!d.outputs && d.workers > 0; }
  /** Pão que fica para a gente comer. */
  get kept() { const s = this.game.s; return Math.max(BALANCE.recruitBread, Math.ceil(BALANCE.breadPerSettlerPerMinute * (s.settlers + this.game.ranks) * MEAL.minutes)); }
  /** O petisco de que há mais. */
  get treat(): Resource | undefined { const { stock } = this.game.s, r = TREATS.reduce((a, b) => (stock[b] > stock[a] ? b : a)); return stock[r] >= 1 ? r : undefined; }
  /** Há disto para dar? */
  has(m: Meal) { return m === 'pao' ? this.game.s.stock.pao > this.kept : !!this.treat; }
  /** Segundos que uma merenda dura agora. */
  get lasts() { return MEAL.seconds * this.game.charters.times('meal'); }

  /** Escolhe a merenda de uma oficina (sem nada, deixa de a dar). O que já se comeu dura até ao fim. */
  set(id: number, m?: Meal) { const b = this.game.s.buildings.find(q => q.id === id); if (b && this.serves(b)) { if (m) b.meal = m; else delete b.meal; } }
  /** A mesma merenda para todas. */
  setAll(m?: Meal) { for (const b of this.game.s.buildings) this.set(b.id, m); }

  /** Quantas vezes mais depressa trabalha esta oficina por causa da merenda. */
  pace(b: Building) { return b.fed && b.ate ? MEAL.pace[b.ate] : 1; }
  /** Passou tempo de trabalho: acaba-se uma merenda e, se houver mais, começa outra. */
  step(b: Building, dt: number) {
    if (b.fed && (b.fed -= dt) <= 0) { delete b.fed; delete b.ate; }
    if (b.fed || !b.meal || !this.has(b.meal) || !this.serves(b)) return;
    this.game.s.stock[b.meal === 'pao' ? 'pao' : this.treat!]--;
    b.fed = this.lasts; b.ate = b.meal;
  }
}
