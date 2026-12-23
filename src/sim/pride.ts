import { BUILDINGS, type BuildingType } from './data';
import type { CharterRules } from './charters';
import type { Game } from './game';

/** Uma benfeitoria: a melhoria para sempre que se escolhe cada vez que o prestígio da vila sobe um degrau. */
export interface Boon extends CharterRules { id: string }
export const BOONS: Boon[] = [
  { id: 'calcada', carry: 1.6 },
  { id: 'mestres', build: 1.5 },
  { id: 'celeiro', bread: 0.7 },
  { id: 'fama', growth: 0.7 },
  { id: 'feira', work: { mercado: 1.35, estalagem: 1.35 }, gain: 1.15 },
  { id: 'oficios', upgrade: 0.6 },
  { id: 'mesa', meal: 1.75 },
  { id: 'guarda', train: 1.4, hire: 0.5 },
  { id: 'capitao', captains: 1 }
];
/** Prestígio que cada degrau pede. */
export const STEPS = [8, 16, 26, 38, 50];
/** O que dá prestígio sem ser edifício novo. */
export const PRIDE = { castle: 2, manor: 1, manors: 8, walls: 4, walled: 6 };

export type PrideEvent = { kind: 'prideDue'; level: number } | { kind: 'boon'; id: string };

/** O prestígio da vila: o que é bonito de ver conta, e o que já lá está muitas vezes conta cada vez menos. */
export class Pride {
  private told: number;
  private cache?: { from: string[] | undefined; n: number; list: Boon[] };
  constructor(private game: Game) { this.told = this.level; }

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

  /** As benfeitorias escolhidas, por ordem (ficam, mesmo que o prestígio desça). */
  get mine(): Boon[] {
    const from = this.game.s.boons, n = from?.length ?? 0;
    if (!this.cache || this.cache.from !== from || this.cache.n !== n) this.cache = { from, n, list: (from ?? []).flatMap(id => BOONS.find(b => b.id === id) ?? []) };
    return this.cache.list;
  }
  /** Há uma benfeitoria por escolher? */
  get due() { return this.mine.length < Math.min(this.level, BOONS.length); }
  get options() { const { mine } = this; return BOONS.filter(b => !mine.includes(b)); }
  choose(id: string): 'none' | null {
    const g = this.game, b = this.options.find(q => q.id === id);
    if (!b || !this.due) return 'none';
    g.s.boons = [...(g.s.boons ?? []), id];
    g.events.push({ kind: 'boon', id });
    return null;
  }

  step() {
    const { level } = this;
    if (level > this.told && this.due) this.game.events.push({ kind: 'prideDue', level });
    this.told = Math.max(this.told, level);
  }
}
