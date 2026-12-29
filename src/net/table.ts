import { Brain, lordOf, type Lord, type Mind } from '../sim/brain';
import type { Game, GameState } from '../sim/game';
import type { Level } from '../sim/levels';
import { RIVAL } from '../sim/rivals';
import { scoreOf } from '../sim/score';
import { SEATS } from '../sim/seats';
import type { Channel, Data, Peer } from './channel';
import { join } from './room';
import { Session, type Ticket } from './session';

/** Uma partida a sós contra vilas do computador: onde fico, e quem se senta em que lugar. */
export interface TableSetup { seat: number; name: string; land: string; minutes: number; level: Level; foes: { lord: string; seat: number; name: string }[] }
export interface TableSave { setup: TableSetup; now: number; me: Ticket; foes: { ticket: Ticket; game: GameState; mind: Mind }[] }
export interface Foe { lord: Lord; session: Session; game?: Game; brain?: Brain; debt: number }

/** Passo da simulação das vilas do computador (s): mais largo do que o da do jogador, que ninguém está a olhar de perto. */
const STEP = 0.2;

/**
 * A mesa: uma sala como a de jogar em rede, mas toda dentro deste aparelho. Cada vila do computador tem a sua sessão, o
 * seu jogo e a sua cabeça, e só sabe das outras o que a sala mostra. O relógio é da mesa, por isso pode parar e andar depressa.
 */
export class Table {
  readonly session: Session; readonly foes: Foe[];
  private now: number; private beat = 0;
  private room = new Map<string, Data>();

  constructor(readonly setup: TableSetup, private saved?: TableSave) {
    this.now = saved?.now ?? 1e12;
    const open = (id: string, name: string, land = '') => new Session(this.channel(id), id, name, () => this.now, land);
    this.session = open('jogador', setup.name, setup.land);
    this.foes = setup.foes.map(f => ({ lord: lordOf(f.lord), session: open(`vila${f.seat}${f.lord}`, f.name), debt: 0 }));
    if (saved) { this.session.resume(saved.me); this.foes.forEach((f, k) => f.session.resume(saved.foes[k].ticket)); }
    else {
      this.session.sit(setup.seat); this.foes.forEach((f, k) => f.session.sit(setup.foes[k].seat));
      this.pass(3); this.session.start(setup.minutes); // quem já está sentado entra assim que a vê começar
    }
    this.pass(1);
  }
  private get all() { return [this.session, ...this.foes.map(f => f.session)]; }
  private pass(seconds: number) { for (let t = 0; t < seconds; t += 0.5) { this.now += 500; for (const s of this.all) s.tick(); } }

  private channel(id: string): Channel {
    this.room.set(id, {});
    return {
      set: patch => { const d = { ...this.room.get(id), ...patch }; for (const k of Object.keys(d)) if (d[k] === null) delete d[k]; this.room.set(id, d); },
      peers: () => [...this.room].map(([peer, data]): Peer => ({ peer, me: peer === id, data })),
      connected: () => true, close: () => { this.room.delete(id); }
    };
  }

  /** Põe cada vila do computador no seu sítio do mapa. */
  settle(make: (seat: number, saved?: GameState) => Game) {
    this.foes.forEach((f, k) => {
      const was = this.saved?.foes[k], g = make(this.setup.foes[k].seat, was?.game), { session } = f;
      f.game = g; join(g, session, SEATS, !was);
      f.brain = new Brain(g, f.lord, this.setup.level, () => [...session.players.values()].filter(p => p.playing && p.seat >= 0), was?.mind);
    });
    this.saved = undefined;
    this.pass(1.5); // para já se verem todas quando o mapa abrir
  }

  /** Passam `dt` segundos de partida para todas as vilas. */
  advance(dt: number) {
    if (this.session.fin) return;
    this.now += dt * 1000;
    if ((this.beat += dt) >= 0.25) {
      this.beat = 0;
      for (const s of this.all) s.tick();
      for (const f of this.foes) f.session.reach(scoreOf(f.game!).total, RIVAL.points, RIVAL.hold);
    }
    let busy = false;
    for (const f of this.foes) {
      for (f.debt += dt; f.debt >= STEP; f.debt -= STEP) f.game!.step(STEP);
      // Uma vila de cada vez a pensar, para não se notar.
      if (f.brain!.tick(dt) && !busy) { busy = true; f.brain!.think(); }
    }
  }

  save(): TableSave { return { setup: this.setup, now: this.now, me: this.session.ticket(), foes: this.foes.map(f => ({ ticket: f.session.ticket(), game: f.game!.s, mind: f.brain!.mind })) }; }
}
