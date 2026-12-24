import type { Game } from './game';
import type { Raid } from './war';

/** Quanto a vila aguenta. A sós, se a Resistência chegar a zero, a vila cai e a partida acaba. */
export const GRIT = {
  full: 100,
  /** Daqui para baixo já é caso para aflição. */
  low: 40,
  /** O que se perde num assalto: o mínimo e quanto mais, conforme a força deles sobre a nossa defesa. Se só arrombaram a porta, menos. */
  raid: { least: 16, more: 30, edge: 1.5, gate: 0.7 },
  /** Sem pão, por minuto. */
  hunger: 7,
  /** Em paz e com pão, por minuto; e o ânimo de repelir um assalto. */
  peace: 1.5, won: 6
};

/** O aperto de Castela numa partida a sós: a força cresce com os minutos e, de tantas em tantas, vem a hoste. */
export const PRESS = {
  /** Minutos de folga antes de começarem a vir mais fortes. */
  from: 7,
  /** A partir do meio da partida crescem mais depressa (estas vezes, por cima do que já cresciam), até deixarem de apertar mais. */
  mid: { from: 14, to: 36, k: 1.2 },
  /** Contra uma torre da fronteira só vem esta parte deles. */
  post: 0.5,
  /** Depois de um saque, quanto mais demoram a voltar (1 = o dobro do costume). */
  rest: 0.4,
  /** De quantas em quantas incursões vem a hoste, e quantas vezes mais forte. */
  host: { every: 4, k: 1.4 }
};

export type GritEvent = { kind: 'gritHit'; n: number; left: number } | { kind: 'fell'; why: Blame };
export type Blame = 'raid' | 'hunger';

/** A Resistência da vila (0 a 100). */
export class Grit {
  constructor(private game: Game) {}
  /** Só conta a sós: na sala perde-se por pontos. */
  get on() { return !!this.game.ground.peril; }
  get value() { return this.game.s.grit ?? GRIT.full; }
  get fallen(): Blame | undefined { return this.game.s.fallen; }

  private drop(n: number, why: Blame) {
    const s = this.game.s;
    if (!this.on || s.fallen) return;
    s.grit = Math.max(0, this.value - n);
    if (s.grit > 0) return;
    s.fallen = why;
    this.game.events.push({ kind: 'fell', why });
  }
  /** Quanto custaria perder contra esta força. */
  cost(strength: number, defence: number, gate = false) {
    const { least, more, edge } = GRIT.raid, k = Math.min(1, Math.max(0, strength / Math.max(1, defence) - 1) / edge);
    return Math.round((least + more * k) * (gate ? GRIT.raid.gate : 1) * this.game.rules.fall);
  }
  /** Entraram na vila. */
  hit(r: Raid, defence: number) {
    if (!this.on) return;
    const n = this.cost(r.strength, defence, !!r.gate);
    this.drop(n, 'raid');
    this.game.events.push({ kind: 'gritHit', n, left: Math.ceil(this.value) });
  }
  won() { if (this.on && this.game.s.grit !== undefined) this.game.s.grit = Math.min(GRIT.full, this.value + GRIT.won); }

  step(dt: number) {
    if (!this.on) return;
    const s = this.game.s;
    if (s.starving) { this.drop((GRIT.hunger * this.game.rules.fall * dt) / 60, 'hunger'); return; }
    if (this.value < GRIT.full && !this.game.war.foes.length) s.grit = Math.min(GRIT.full, this.value + (GRIT.peace * dt) / 60);
  }
}
