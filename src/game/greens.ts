import { Mesh, Scene } from '@babylonjs/core';
import type { Look } from '../look';
import { kitRef, type HouseInstance, type KitPool } from '../models';
import { frontCells, keyOf, lotCells } from '../sim/grid';
import type { Game } from '../sim/game';
import type { Vegetation } from '../vegetation';
import { BUILDINGS } from '../sim/data';
import { furnish, type Piece } from './decor';
import { popScale } from './motion';
import { dress } from '../branches';

const PROPS = ['candeeiro', 'canteiro', 'cipreste', 'sebe', 'gato', 'banco', 'lenha', 'barris', 'carroca', 'poco', 'estendal', 'laranjeira'];
const TREES = ['oliveira', 'freixo', 'castanheiro'];
/** Só estas fazem sombra (as outras são baixas e a sombra não se via). */
const SHADED = new Set(['candeeiro', 'cipreste', 'laranjeira', 'estendal', 'poco', 'carroca']);
const NOBLE = new Set(['camara', 'igreja', 'misericordia', 'paco']);
/** Segundos que uma peça nova leva a saltar do chão. */
const POP = 1.1;

/** Desenha os enfeites da vila do jogador (decor.ts) e refá-los quando ela muda. */
export class Greens {
  private pool?: KitPool; private names = new Map<string, number>();
  private trees = new Map<string, { m: Mesh; buf: Float32Array; col: Float32Array }>();
  private at: (Piece & { x: number; y: number; z: number; rot: number; age: number })[] = [];
  private key = ''; private wait = 0; private fresh = true;
  /** Onde há candeeiros (a lanterna) e bancos, para as luzes e para a gente. */
  lamps: { x: number; y: number; z: number }[] = []; benches: { x: number; z: number; yaw: number }[] = [];
  /** Muda sempre que os candeeiros mudam. */
  version = 0;

  constructor(scene: Scene, look: Look, private game: Game, private ground: (x: number, z: number) => number, private taken: () => Set<number>, private veg: Vegetation | undefined, private most: number) {
    const kit = kitRef.edif;
    if (!kit) return;
    const have = PROPS.filter(n => kit.index(n) >= 0);
    this.pool = kit.pool('enfeites', scene, have.map(n => kit.index(n)));
    have.forEach((n, i) => { this.names.set(n, kit.index(n)); const m = this.pool!.meshes[i]; if (SHADED.has(n)) look.addCaster(m); look.addReceiver(m); });
    for (const sp of TREES) {
      const base = kitRef.trees?.nearModel(sp);
      if (!base) continue;
      const m = base.clone(`enfeite_${sp}`), cap = 80;
      m.makeGeometryUnique(); m.isPickable = false; m.alwaysSelectAsActiveMesh = true; dress(m);
      const buf = new Float32Array(16 * cap), col = new Float32Array(4 * cap).fill(1);
      m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceSetBuffer('color', col, 4, false);
      m.setEnabled(false); look.addCaster(m); look.addReceiver(m);
      this.trees.set(sp, { m, buf, col });
    }
  }

  private plan() {
    const { game } = this, { grid, ground, walls } = game, lots = new Map<number, number>(), noble = new Set<number>(), men = this.taken();
    for (const b of game.s.buildings) {
      if (!b.lot || BUILDINGS[b.type].stages || BUILDINGS[b.type].guns) continue;
      const l = grid.lot(b.type, ...b.lot);
      for (const k of lotCells(l)) lots.set(k, b.id);
      if (NOBLE.has(b.type) && b.built >= 1) { const f = frontCells(l); noble.add(f[0]); noble.add(f[f.length - 1]); }
    }
    const free = (i: number, j: number) => {
      const k = keyOf(i, j), { x, z } = grid.center(i, j);
      return !walls.at.has(k) && !men.has(k) && ground.inBounds(x, z) && ground.slope(x, z) < 0.8 && !ground.reserved?.(x, z, 3) && !ground.blocked?.(x, z, 3) && !ground.trail?.(x, z, 3.5);
    };
    const walled = (i: number, j: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (walls.at.has(keyOf(i + a, j + b))) return true; return false; };
    const was = new Map(this.at.map(p => [`${p.id}${p.name}`, p.age])), G = this.ground;
    this.at = furnish({ streets: game.streets, lots, free, walled, steep: (i, j) => { const { x, z } = grid.center(i, j); return ground.slope(x, z) > 0.5; }, noble }, this.most).map(p => {
      const { x, z } = grid.world(p.gx, p.gz), r = p.tree ? 0.4 : 0.9;
      return { ...p, x, z, y: Math.min(G(x, z), G(x - r, z), G(x + r, z), G(x, z - r), G(x, z + r)) - 0.03, rot: grid.rot + p.turn, age: was.get(`${p.id}${p.name}`) ?? (this.fresh ? POP : -Math.random() * 0.5) };
    });
    this.fresh = false;
    for (const p of this.at) if (p.age <= 0) this.veg?.clearAround(p.x, p.z, p.tree ? 3 : 2);
    this.benches = this.at.filter(p => p.name === 'banco').map(p => ({ x: p.x - Math.sin(p.rot) * 1.3, z: p.z - Math.cos(p.rot) * 1.3, yaw: p.rot }));
    this.lamps = this.at.filter(p => p.name === 'candeeiro').map(p => ({ x: p.x - Math.sin(p.rot) * 0.78 * p.size, y: p.y + 2.83 * p.size, z: p.z - Math.cos(p.rot) * 0.78 * p.size }));
    this.version++;
  }

  private draw() {
    const props: HouseInstance[] = [], n = new Map(TREES.map(s => [s, 0]));
    for (const p of this.at) {
      if (p.age <= 0) continue;
      const [w, h] = p.age < POP ? popScale(p.age) : [1, 1], t = this.trees.get(p.name), S = p.size;
      if (!t) { const variant = this.names.get(p.name); if (variant !== undefined) props.push({ variant, x: p.x, y: p.y, z: p.z, rot: p.rot, sx: S * w, sy: S * h, sz: S * w, tint: [1, 1, 1] }); continue; }
      const i = n.get(p.name)!, c = Math.cos(p.rot) * S * w, s = Math.sin(p.rot) * S * w;
      if (i * 16 >= t.buf.length) continue;
      t.buf.set([c, 0, -s, 0, 0, S * h, 0, 0, s, 0, c, 0, p.x, p.y - 0.2, p.z, 1], i * 16); n.set(p.name, i + 1);
    }
    this.pool?.set(props);
    for (const [sp, t] of this.trees) { const k = n.get(sp)!; t.m.setEnabled(k > 0); if (k) { t.m.thinInstanceCount = k; t.m.thinInstanceBufferUpdated('matrix'); } }
  }

  /** O chão mexeu: assenta outra vez. */
  redrape() { this.key = ''; }

  sync(dt: number) {
    if (!this.pool) return;
    if ((this.wait -= dt) < 0) {
      this.wait = 0.6;
      const g = this.game, key = `${g.version}/${g.s.buildings.filter(b => b.built >= 1).length}/${g.s.soldiers >> 3}`;
      if (key !== this.key) { this.key = key; this.plan(); this.draw(); return; }
    }
    let moving = false;
    for (const p of this.at) if (p.age < POP) { p.age += dt; moving = true; }
    if (moving) this.draw();
  }
}
