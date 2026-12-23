import type { Game } from '../sim/game';
import type { Resource, Stock } from '../sim/data';
import { RIVAL, Rivals, type RivalInfo } from '../sim/rivals';
import { TROPHIES, feats, scoreOf } from '../sim/score';
import type { Session } from './session';
import { encodeTown } from './snapshot';

type P = { x: number; z: number };
/** Quem entra a meio recebe isto por cada minuto já jogado (até 20), para não começar tão atrás. */
const LATE: Partial<Stock> = { madeira: 3, pedra: 3, pao: 1.5, moeda: 1 };

/** Liga uma vila à sala: os outros passam a rivais, os recados entram na simulação e a vila mostra-se a todos. */
export function join(game: Game, session: Session, seats: P[], fresh: boolean): Rivals {
  const rival = (id: string): RivalInfo | undefined => {
    const p = session.players.get(id);
    return p && p.playing && p.seat >= 0 ? { id, seat: p.seat, name: p.name, here: p.here, shield: p.here ? p.shield : 1, x: seats[p.seat].x, z: seats[p.seat].z } : undefined;
  };
  const late = session.elapsed;
  const claims = () => [...session.players.values()].filter(p => p.playing && p.here && p.seat >= 0).map(({ id, seat, feats: f, held }) => ({ id, seat, feats: TROPHIES.map((_, k) => f[k] ?? 0), held }));
  const R = new Rivals(game, { rival, claims, seat: session.seat, send: (to, m) => session.send(to, m) }, Math.max(RIVAL.shield, RIVAL.peace - late));
  game.rivals = R;
  if (fresh && late > 60) for (const r of Object.keys(LATE) as Resource[]) game.s.stock[r] += Math.round(LATE[r]! * Math.min(20, late / 60));
  session.onMessage = (from, m) => R.receive(from, m);
  let town = '', at = -Infinity;
  session.show = () => {
    // A planta muda devagar: faz-se de novo só de dois em dois segundos de jogo.
    if (game.s.time - at > 2 || game.s.time < at) { town = encodeTown(game); at = game.s.time; }
    const s = game.s;
    return { points: scoreOf(game).total, people: s.settlers + game.ranks + R.marching, soldiers: s.soldiers, defence: Math.floor(game.war.guard), shield: R.s.shield, fighting: s.raids.some(r => r.fight), feats: feats(game), held: R.s.held ?? 0, town };
  };
  return R;
}
