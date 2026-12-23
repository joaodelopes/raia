import { Matrix, Mesh, Vector3, type Scene } from '@babylonjs/core';
import type { Flags } from '../flags';
import type { Look } from '../look';
import { kitRef, type HouseInstance, type HouseKit, type KitPool } from '../models';
import type { RtsCamera } from '../camera';
import type { Roads } from '../roads';
import type { RoadTiles } from '../roadtiles';
import type { Settlement } from '../settlement';
import { BUILDINGS } from '../sim/data';
import type { Building, Game, Vec2 } from '../sim/game';
import { cellOf, keyOf } from '../sim/grid';
import type { Terrain } from '../terrain';
import type { Vegetation } from '../vegetation';
import { hash2 } from '../noise';
import { ANNEXES, RANKS } from './models';
import { ZONE, type Pad } from './pads';
import { Ramparts } from './ramparts';
import type { GameView } from './view';

export type RGB = [number, number, number];
/** O que é preciso para desenhar vilas que não são a do jogador. */
export interface TownScene {
  scene: Scene; terrain: Terrain; fort: HouseKit | undefined; look: Look; roads: Roads; flags: Flags; veg: Vegetation; view: GameView; rig: RtsCamera;
  high: boolean;
  /** Onde ficam os nomes por cima do mapa. */
  tags: HTMLElement;
}

/** Uma vila que não é a do jogador: um jogo parado, que só serve de planta para as ruas, as muralhas e o castelo. */
export interface Mirror {
  home?: Settlement; game: Game; tiles: RoadTiles; ramparts: Ramparts;
  text: string; list: HouseInstance[]; cleared: Set<number>; zone: number;
  /** Terreiro de cada edifício e a posição para que foi feito. */
  seats: Map<number, { key: string; pad: Pad }>; moved: Pad[];
  fields: Map<number, Mesh>; stages: number; shown: boolean;
}
interface Tag { el: HTMLElement; dot: HTMLElement; land: HTMLElement; name: HTMLElement; points: HTMLElement; key: string }
/** Um nome por cima do mapa. `near`: a menos destes metros da câmara não se mostra. */
export interface Label { id: string; color: string; land: string; name: string; points: string; at: Vec2; near: number; away?: boolean; lift?: number; cls?: string }

/**
 * Vilas que não são a do jogador, desenhadas com os mesmos modelos, todos juntos em instâncias (uma malha por
 * modelo), sem gente nem bichos. Serve as dos rivais, na sala, e as de Castela, a sós.
 */
export abstract class Towns {
  protected mirrors = new Map<number, Mirror>();
  private houses?: KitPool; private works?: KitPool;
  private tags = new Map<string, Tag>();
  private seen = '';
  private at = new Vector3();

  constructor(protected c: TownScene, name: string) {
    const { scene, view, look } = c;
    this.houses = kitRef.kit?.pool(`casas_${name}`, scene);
    this.works = kitRef.edif?.pool(`vilas_${name}`, scene);
    // Os muros dos terreiros também abrem onde passa uma rua das outras vilas.
    const own = view.pads.onRoad;
    view.pads.onRoad = (x, z) => own?.(x, z) || [...this.mirrors.values()].some(m => Math.hypot(x - m.game.hall.x, z - m.game.hall.z) < 700 && m.tiles.has(keyOf(...m.game.grid.cellAt(x, z))));
    for (const m of [...(this.houses?.meshes ?? []), ...(this.works?.meshes ?? [])]) { look.addCaster(m); look.addReceiver(m); }
  }

  protected mirror(zone: number, game: Game, home?: Settlement): Mirror {
    const { scene, look, roads, view, flags, veg, fort } = this.c;
    for (const s of home?.stages ?? []) for (const q of s.mesh.getChildMeshes()) { look.addCaster(q); look.addReceiver(q); }
    const m: Mirror = {
      home, game, tiles: roads.rivalTiles(game.grid, game.hall), ramparts: new Ramparts(scene, fort, look, game, (x, z) => view.ground(x, z), flags, view.puffs, veg),
      text: '?', zone, list: [], seats: new Map(), moved: [], cleared: new Set(), fields: new Map(), stages: 0, shown: true
    };
    this.mirrors.set(zone, m);
    return m;
  }

  /** Desenha outra vez uma vila, a partir do que o jogo dela diz (`gone`: fica só o sítio vazio). */
  protected paint(m: Mirror, color: RGB, gone = false) {
    const g = m.game, { view, veg, flags } = this.c;
    m.list = [];
    const farms = new Set<number>();
    for (const b of g.s.buildings) if (b.lot) this.put(m, b, color, farms);
    const ids = new Set(g.s.buildings.map(b => b.id));
    for (const [id, q] of m.seats) if (gone || !ids.has(id)) { view.pads.remove(q.pad); m.moved.push(q.pad); m.seats.delete(id); }
    for (const [id, f] of m.fields) if (!farms.has(id)) { f.dispose(); m.fields.delete(id); }
    // Ruas e muralhas por fim, que assentam no chão já mexido.
    for (const k of m.tiles.set(g.streets)) { const p = g.grid.center(...cellOf(k)); veg.clearAround(p.x, p.z, 5.6); }
    for (const q of m.moved) m.tiles.touch(q.x, q.z, view.pads.reach(q) + 2);
    m.tiles.flush();
    m.ramparts.sync(0);
    if (m.moved.length) m.ramparts.redrape();
    m.moved = [];
    const castle = g.s.buildings.filter(b => b.type === 'castelo');
    m.home?.stages.forEach((s, k) => {
      const up = castle[k]?.built ?? 0;
      s.mesh.setEnabled(up > 0);
      s.mesh.position.y = -s.rise * (1 - up);
      if (up <= 0) return;
      if (k >= m.stages) for (const p of s.spots) veg.clearAround(p.x, p.z, 7);
      if (up >= 1 && k >= m.stages) { m.stages = k + 1; flags.add(s.flags); }
    });
  }

  /** Um edifício no seu terreiro; devolve a altura a que assenta. */
  protected put(m: Pick<Mirror, 'list' | 'seats' | 'moved' | 'zone' | 'fields' | 'cleared'>, b: Pick<Building, 'id' | 'type' | 'x' | 'z' | 'rot' | 'built' | 'level'>, color: RGB, farms: Set<number>) {
    const c = Math.cos(b.rot), s = Math.sin(b.rot), { view, veg, terrain, scene } = this.c;
    const id = b.id, level = b.level ?? 1, key = `${b.type},${b.x},${b.z},${b.rot},${level}`;
    let seat = m.seats.get(id);
    if (seat?.key !== key) {
      // O mesmo terreiro que o dono vê: a encosta corta-se de um lado e enche-se do outro.
      if (seat) view.pads.remove(seat.pad);
      const r = view.padRects(b.type, b.x, b.z, b.rot, level);
      m.seats.set(id, seat = { key, pad: view.pads.add(r.main, r.top, (m.zone + 1) * ZONE + id, true) });
      m.moved.push(seat.pad);
    }
    const y = seat.pad.top, up = Math.max(0.03, b.built);
    // As casas pobres e os solares vêm dos edifícios; a casa caiada, do casario das vilas (índices negativos).
    const edif = kitRef.edif, rank = b.type === 'casa' ? RANKS[level - 1] : [], home = rank.length ? edif?.index(rank[Math.floor(hash2(Math.round(b.x), Math.round(b.z), 11) * rank.length)]) ?? -1 : -1;
    const variant = home >= 0 ? home : b.type === 'casa' && kitRef.kit ? -2 : edif?.index(b.type) ?? -1;
    if (variant !== -1) m.list.push({ variant, x: b.x, y, z: b.z, rot: b.rot, sx: 1, sy: up, sz: 1, tint: color });
    if (b.built >= 1 && level > 1) for (const [name, lx, lz, lr] of ANNEXES[b.type]?.slice(0, level - 1) ?? []) {
      const k = edif?.index(name) ?? -1;
      if (k >= 0) m.list.push({ variant: k, x: b.x + lx * c + lz * s, y, z: b.z - lx * s + lz * c, rot: b.rot + lr, sx: 1, sy: 1, sz: 1, tint: color });
    }
    if (b.type === 'moinho' && kitRef.edif && b.built >= 1) {
      const k = kitRef.edif.index('moinho_velas'), p = kitRef.edif.variants[variant]?.pivot;
      if (k >= 0 && p) m.list.push({ variant: k, x: b.x + p[0] * c + p[2] * s, y: y + p[1], z: b.z - p[0] * s + p[2] * c, rot: b.rot, sx: 1, sy: 1, sz: 1, tint: color });
    }
    if (b.type === 'quinta' && b.built >= 1) {
      farms.add(id);
      if (!m.fields.has(id)) { const e = new Mesh('monte_vizinho', scene); e.position.set(b.x, y, b.z); e.rotation.y = b.rot; view.makeField(e); m.fields.set(id, e); }
    }
    if (!m.cleared.has(id)) {
      m.cleared.add(id);
      veg.clearAround(b.x, b.z, BUILDINGS[b.type].footprint + 6);
      terrain.paint(b.x, b.z, BUILDINGS[b.type].footprint * 0.5 + 4, b.type === 'quinta' ? [0.5, 0.2, 0] : [0.15, 0.4, 0.03]);
    }
    return y;
  }

  /** Vilas à vista: só essas é que gastam desenho. */
  protected inView(p: Vec2, r = 700): boolean {
    const cam = this.c.rig.cam, far = this.c.high ? 3000 : 1500;
    if (Math.hypot(p.x - cam.target.x, p.z - cam.target.z) > far + 500) return false;
    this.at.set(p.x, this.c.terrain.heightAt(p.x, p.z), p.z);
    const planes = this.c.scene.frustumPlanes;
    return !planes || planes.every(q => q.dotCoordinate(this.at) > -r);
  }

  /** Vê que vilas estão à vista e, se alguma coisa mudou, junta tudo o que se desenha. `more`: edifícios soltos. */
  protected refresh(redo: boolean, more: HouseInstance[] = []) {
    const vis = [...this.mirrors].map(([zone, m]) => { const v = this.inView(m.game.hall); if (v !== m.shown || redo) { m.shown = v; m.ramparts.show(v); for (const f of m.fields.values()) f.setEnabled(v); } return v ? zone : ''; }).join();
    if (!redo && vis === this.seen) return;
    this.seen = vis;
    const all = [...[...this.mirrors.values()].filter(m => m.shown).flatMap(m => m.list), ...more];
    this.houses?.set(all.filter(h => h.variant < 0).map(h => ({ ...h, variant: -1 - h.variant })));
    this.works?.set(all.filter(h => h.variant >= 0));
  }

  // ---------- Nomes por cima do mapa ----------

  protected abstract pick(id: string): void;

  private tag(id: string): Tag {
    let t = this.tags.get(id);
    if (!t) {
      const el = document.createElement('button'), dot = document.createElement('i'), land = document.createElement('span'), name = document.createElement('small'), points = document.createElement('b');
      el.append(dot, land, name, points);
      el.onclick = () => this.pick(id);
      this.c.tags.append(el);
      this.tags.set(id, t = { el, dot, land, name, points, key: '' });
    }
    return t;
  }

  protected label(list: Label[]) {
    const { scene, rig, terrain } = this.c, cam = rig.cam, eng = scene.getEngine(), w = eng.getRenderWidth(), h = eng.getRenderHeight(), k = eng.getRenderingCanvas()!.clientWidth / w;
    const on = new Set<string>(), M = scene.getTransformMatrix(), view = cam.viewport.toGlobal(w, h);
    for (const l of list) {
      this.at.set(l.at.x, terrain.heightAt(l.at.x, l.at.z) + (l.lift ?? 45), l.at.z);
      const d = Vector3.Distance(cam.position, this.at), p = Vector3.Project(this.at, Matrix.IdentityReadOnly, M, view);
      if (d < l.near || p.z < 0 || p.z > 1 || p.x < 0 || p.x > w || p.y * k < 66 || p.y > h) continue; // por baixo da barra de cima não se liam
      const t = this.tag(l.id), key = [l.color, l.land, l.name, l.points, l.away, l.cls].join('/');
      on.add(l.id);
      if (t.key !== key) {
        t.key = key; t.dot.style.background = l.color; t.land.textContent = l.land; t.name.textContent = l.name; t.points.textContent = l.points;
        t.el.className = `tag ${l.cls ?? ''}${l.away ? ' away' : ''}`;
      }
      t.el.style.transform = `translate(-50%, -100%) translate(${(p.x * k).toFixed(1)}px, ${(p.y * k).toFixed(1)}px)`;
      t.el.style.zIndex = String(Math.round(4000 - d / 3));
    }
    for (const [id, t] of this.tags) t.el.classList.toggle('hidden', !on.has(id));
  }
}
