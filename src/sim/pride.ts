import { BUILDINGS, type BuildingType } from './data';
import type { Game } from './game';

/** Prestígio que cada degrau pede: a cada um, el-rei concede um privilégio (charters.ts), um por época. Uma fonte chega para o primeiro. */
export const STEPS = [4, 10, 18];
/** O que dá prestígio sem ser edifício novo. */
export const PRIDE = { castle: 2, manor: 1, manors: 8, walls: 4, walled: 6 };

/** O prestígio da vila: o que é bonito de ver conta, e o que já lá está muitas vezes conta cada vez menos. */
export class Pride {
  constructor(private game: Game) {}

  /** De onde vem o prestígio, para se poder explicar. */
  get parts(): { id: BuildingType | 'solar' | 'cerca'; n: number; worth: number }[] {
    const g = this.game, seen = new Map<BuildingType, { n: number; worth: number }>();
    let manors = 0, castle = 0;
    for (const b of g.s.buildings) {
      if (b.built < 1 || g.havoc.stage(b) > 1) continue;
      if (b.type === 'castelo') castle++;
      if (b.type === 'casa' && b.level === 3) manors++;
      const v = BUILDINGS[b.type].beauty;
      if (!v) continue;
      const e = seen.get(b.type) ?? { n: 0, worth: 0 };
      e.worth += Math.floor(v / 2 ** e.n); e.n++;
      seen.set(b.type, e);
    }
    const out: ReturnType<Pride['of']> = [...seen].map(([id, e]) => ({ id, ...e }));
    if (castle) out.push({ id: 'castelo', n: castle, worth: castle * PRIDE.castle });
    if (manors) out.push({ id: 'solar', n: manors, worth: Math.min(PRIDE.manors, manors * PRIDE.manor) });
    if (g.walls.sheltered >= PRIDE.walled) out.push({ id: 'cerca', n: 1, worth: PRIDE.walls });
    return out;
  }
  private of() { return this.parts; }
  /** Quanto dava mais um edifício destes, agora. */
  next(type: BuildingType) { const v = BUILDINGS[type].beauty; return v ? Math.floor(v / 2 ** this.game.s.buildings.filter(b => b.type === type).length) : 0; }
  get value() { return this.parts.reduce((n, p) => n + p.worth, 0); }
  /** Degraus a que já chegou. */
  get level() { const v = this.value; return STEPS.filter(n => v >= n).length; }
}
