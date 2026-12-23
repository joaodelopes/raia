import { landName } from '../i18n';
import { kitRef } from '../models';
import type { Player, Session } from '../net/session';
import { decodeTown, townBuildings, type Town } from '../net/snapshot';
import { buildSettlement, castleDistance, homeDef } from '../settlement';
import { Game } from '../sim/game';
import { SEATS } from '../sim/seats';
import type { Terrain } from '../terrain';
import { Towns, type Label, type Mirror, type RGB, type TownScene } from './towns';

export const rgb = (hex: string): RGB => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255) as RGB;

/**
 * As vilas dos rivais no mapa. Cada uma chega em poucas letras pela sala. A tinta das barras é a cor do jogador.
 */
export class RivalTowns extends Towns {
  private wait = 1.5;

  constructor(c: TownScene, private full: Terrain, private session: Session, private onPick: (seat: number) => void) { super(c, 'rivais'); }

  private open(seat: number): Mirror {
    const home = buildSettlement(this.c.scene, this.c.terrain, homeDef(SEATS[seat]), kitRef.kit, this.c.fort, kitRef.edif, this.full), h = home.hall;
    return this.mirror(seat, new Game(h, h, { slope: () => 0, inBounds: () => true, castle: (x, z) => castleDistance(home, x, z) < 3 }), home);
  }

  /** A terra de um rival, já escolhida no relevo (o computador precisa dela antes de haver o que mostrar). */
  settle(seat: number) { return (this.mirrors.get(seat) ?? this.open(seat)).home!; }

  /** Refaz uma vila a partir da planta que o dono mandou. */
  private draw(seat: number, m: Mirror, t: Town | null) {
    const g = m.game, town = t ?? { stages: 0, rising: 0, buildings: [], streets: [], walls: [], queue: [] };
    Object.assign(g.s, { buildings: [g.hall, ...townBuildings(town, g.grid, 1)], streets: town.streets, walls: town.walls, wallQueue: town.queue, wallWork: 0 });
    g.touch();
    this.paint(m, rgb(SEATS[seat].color), !t);
  }

  sync(dt: number, points: number) {
    const players = [...this.session.players.values()].filter(p => p.playing && p.seat >= 0);
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      let redo = false;
      const alive = new Set(players.map(p => p.seat));
      for (const [seat, m] of this.mirrors) if (!alive.has(seat) && m.text) { m.text = ''; this.draw(seat, m, null); m.list = []; redo = true; } // saiu de vez: ficam as ruínas do castelo
      for (const p of players) {
        const m = this.mirrors.get(p.seat);
        if (m && m.text === p.town) continue;
        const q = m ?? this.open(p.seat);
        q.text = p.town; this.draw(p.seat, q, decodeTown(p.town));
        redo = true;
        break; // uma vila de cada vez, para o jogo não soluçar
      }
      this.refresh(redo);
    }
    this.label(this.names(players, points));
  }

  protected pick(id: string) { this.onPick(+id); }
  private names(players: Player[], mine: number): Label[] {
    const one = (seat: number, land: string, name: string, points: number, away: boolean, near: number): Label => ({ id: String(seat), color: SEATS[seat].color, land: landName(seat, land), name, points: String(points), at: SEATS[seat], away, near });
    const S = this.session, l = players.map(p => one(p.seat, p.land, p.name, p.points, !p.here, 160));
    if (S.seat >= 0) l.push(one(S.seat, S.land, S.name, mine, false, 700));
    return l;
  }
}
