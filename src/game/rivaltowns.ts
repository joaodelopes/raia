import { Matrix, Mesh, Vector3, type Scene } from '@babylonjs/core';
import type { Flags } from '../flags';
import { landName } from '../i18n';
import type { Look } from '../look';
import { kitRef, type HouseInstance, type HouseKit, type KitPool } from '../models';
import type { Player, Session } from '../net/session';
import { decodeTown, townBuildings, type Town } from '../net/snapshot';
import type { RtsCamera } from '../camera';
import type { Roads } from '../roads';
import type { RoadTiles } from '../roadtiles';
import { buildSettlement, castleDistance, homeDef, type Settlement } from '../settlement';
import { BUILDINGS, type BuildingType } from '../sim/data';
import { Game, type Building } from '../sim/game';
import { cellOf, keyOf } from '../sim/grid';
import { SEATS } from '../sim/seats';
import type { Terrain } from '../terrain';
import type { Vegetation } from '../vegetation';
import { ZONE, type Pad } from './pads';
import { Ramparts } from './ramparts';
import type { GameView } from './view';

export const rgb = (hex: string): [number, number, number] => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255) as [number, number, number];

/** Uma vila de outro jogador: um jogo parado, que só serve de planta para as ruas, as muralhas e o castelo. */
interface Mirror {
  home: Settlement; game: Game; tiles: RoadTiles; ramparts: Ramparts;
  text: string; list: HouseInstance[]; cleared: Set<number>; zone: number;
  /** Terreiro de cada edifício e a posição para que foi feito. */
  seats: Map<number, { key: string; pad: Pad }>; moved: Pad[];
  fields: Map<number, Mesh>; stages: number; shown: boolean;
}
interface Tag { el: HTMLElement; land: HTMLElement; name: HTMLElement; points: HTMLElement; key: string }

/**
 * As vilas dos rivais no mapa. Cada uma chega em poucas letras pela sala e desenha-se com os mesmos modelos, todos
 * juntos em instâncias (uma malha por modelo), sem gente nem bichos. A tinta das barras é a cor do jogador.
 */
export class RivalTowns {
  private mirrors = new Map<number, Mirror>();
  private houses?: KitPool; private works?: KitPool;
  private tags = new Map<number, Tag>();
  private wait = 1.5; private seen = '';
  private at = new Vector3();

  constructor(private scene: Scene, private terrain: Terrain, private full: Terrain, private fort: HouseKit | undefined, private look: Look, private roads: Roads, private flags: Flags,
    private veg: Vegetation, private view: GameView, private session: Session, private rig: RtsCamera, private high: boolean, private root: HTMLElement, private onPick: (seat: number) => void) {
    this.houses = kitRef.kit?.pool('casas_rivais', scene);
    this.works = kitRef.edif?.pool('vilas_rivais', scene);
    // Os muros dos terreiros também abrem onde passa uma rua das outras vilas.
    const own = view.pads.onRoad;
    view.pads.onRoad = (x, z) => own?.(x, z) || [...this.mirrors.values()].some(m => Math.hypot(x - m.game.hall.x, z - m.game.hall.z) < 700 && m.tiles.has(keyOf(...m.game.grid.cellAt(x, z))));
    for (const m of [...(this.houses?.meshes ?? []), ...(this.works?.meshes ?? [])]) { look.addCaster(m); look.addReceiver(m); }
  }

  private open(seat: number): Mirror {
    const home = buildSettlement(this.scene, this.terrain, homeDef(SEATS[seat]), kitRef.kit, this.fort, kitRef.edif, this.full), h = home.hall;
    for (const s of home.stages) for (const q of s.mesh.getChildMeshes()) { this.look.addCaster(q); this.look.addReceiver(q); }
    const game = new Game(h, h, { slope: () => 0, inBounds: () => true, castle: (x, z) => castleDistance(home, x, z) < 3 });
    const tiles = this.roads.rivalTiles(game.grid, h), ground = (x: number, z: number) => this.view.ground(x, z);
    const m: Mirror = { home, game, tiles, ramparts: new Ramparts(this.scene, this.fort, this.look, game, ground, this.flags, this.view.puffs, this.veg), text: '?', zone: seat, list: [], seats: new Map(), moved: [], cleared: new Set(), fields: new Map(), stages: 0, shown: true };
    this.mirrors.set(seat, m);
    return m;
  }

  /** Refaz uma vila a partir da planta que o dono mandou. */
  private draw(seat: number, m: Mirror, t: Town | null) {
    const g = m.game, hall = g.hall, color = rgb(SEATS[seat].color);
    const town = t ?? { stages: 0, rising: 0, buildings: [], streets: [], walls: [], queue: [] };
    Object.assign(g.s, { buildings: [hall, ...townBuildings(town, g.grid, 1)], streets: town.streets, walls: town.walls, wallQueue: town.queue, wallWork: 0 });
    g.touch();
    m.list = [];
    const farms = new Set<number>();
    for (const b of g.s.buildings) if (b.lot) this.put(m, b, color, farms);
    const ids = new Set(g.s.buildings.map(b => b.id));
    for (const [id, q] of m.seats) if (!t || !ids.has(id)) { this.view.pads.remove(q.pad); m.moved.push(q.pad); m.seats.delete(id); }
    for (const [id, f] of m.fields) if (!farms.has(id)) { f.dispose(); m.fields.delete(id); }
    // Ruas e muralhas por fim, que assentam no chão já mexido.
    for (const k of m.tiles.set(g.streets)) { const p = g.grid.center(...cellOf(k)); this.veg.clearAround(p.x, p.z, 5.6); }
    for (const q of m.moved) m.tiles.touch(q.x, q.z, this.view.pads.reach(q) + 2);
    m.tiles.flush();
    m.ramparts.sync(0);
    if (m.moved.length) m.ramparts.redrape();
    m.moved = [];
    const castle = g.s.buildings.filter(b => b.type === 'castelo');
    m.home.stages.forEach((s, k) => {
      const up = castle[k]?.built ?? 0;
      s.mesh.setEnabled(up > 0);
      s.mesh.position.y = -s.rise * (1 - up);
      if (up <= 0) return;
      if (k >= m.stages) for (const p of s.spots) this.veg.clearAround(p.x, p.z, 7);
      if (up >= 1 && k >= m.stages) { m.stages = k + 1; this.flags.add(s.flags); }
    });
  }

  private put(m: Mirror, b: Building, color: [number, number, number], farms: Set<number>) {
    const c = Math.cos(b.rot), s = Math.sin(b.rot), T = this.terrain;
    const id = b.id, key = `${b.type},${b.x},${b.z},${b.rot}`;
    let seat = m.seats.get(id);
    if (seat?.key !== key) {
      // O mesmo terreiro que o dono vê: a encosta corta-se de um lado e enche-se do outro.
      if (seat) this.view.pads.remove(seat.pad);
      const r = this.view.padRects(b.type, b.x, b.z, b.rot);
      m.seats.set(id, seat = { key, pad: this.view.pads.add(r.main, r.top, (m.zone + 1) * ZONE + id, true) });
      m.moved.push(seat.pad);
    }
    const y = seat.pad.top, up = Math.max(0.03, b.built);
    const kit = b.type === 'casa' && kitRef.kit ? kitRef.kit : kitRef.edif, variant = kit === kitRef.kit ? 1 : kitRef.edif?.index(b.type) ?? -1;
    if (variant >= 0) m.list.push({ variant: kit === kitRef.kit ? -1 - variant : variant, x: b.x, y, z: b.z, rot: b.rot, sx: 1, sy: up, sz: 1, tint: color });
    if (b.type === 'moinho' && kitRef.edif && b.built >= 1) {
      const k = kitRef.edif.index('moinho_velas'), p = kitRef.edif.variants[variant]?.pivot;
      if (k >= 0 && p) m.list.push({ variant: k, x: b.x + p[0] * c + p[2] * s, y: y + p[1], z: b.z - p[0] * s + p[2] * c, rot: b.rot, sx: 1, sy: 1, sz: 1, tint: color });
    }
    if (b.type === 'quinta' && b.built >= 1) {
      farms.add(id);
      if (!m.fields.has(id)) { const e = new Mesh('monte_rival', this.scene); e.position.set(b.x, y, b.z); e.rotation.y = b.rot; this.view.makeField(e); m.fields.set(id, e); }
    }
    if (!m.cleared.has(id)) {
      m.cleared.add(id);
      this.veg.clearAround(b.x, b.z, BUILDINGS[b.type as BuildingType].footprint + 6);
      T.paint(b.x, b.z, BUILDINGS[b.type].footprint * 0.5 + 4, b.type === 'quinta' ? [0.5, 0.2, 0] : [0.15, 0.4, 0.03]);
    }
  }

  /** Vilas à vista: só essas é que gastam desenho. */
  private inView(m: Mirror): boolean {
    const cam = this.rig.cam, h = m.home.hall, far = this.high ? 3000 : 1500;
    if (Math.hypot(h.x - cam.target.x, h.z - cam.target.z) > far + 500) return false;
    this.at.set(h.x, this.terrain.heightAt(h.x, h.z), h.z);
    const planes = this.scene.frustumPlanes;
    return !planes || planes.every(p => p.dotCoordinate(this.at) > -700);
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
      const vis = [...this.mirrors].map(([seat, m]) => { const v = this.inView(m); if (v !== m.shown || redo) { m.shown = v; m.ramparts.show(v); for (const f of m.fields.values()) f.setEnabled(v); } return v ? seat : ''; }).join();
      if (redo || vis !== this.seen) { this.seen = vis; this.fill(); }
    }
    this.label(players, points);
  }

  private fill() {
    const list = [...this.mirrors.values()].filter(m => m.shown), all = list.flatMap(m => m.list);
    this.houses?.set(all.filter(h => h.variant < 0).map(h => ({ ...h, variant: -1 - h.variant })));
    this.works?.set(all.filter(h => h.variant >= 0));
  }

  // ---------- Nomes por cima das vilas ----------

  private tag(seat: number): Tag {
    let t = this.tags.get(seat);
    if (!t) {
      const el = document.createElement('button'), dot = document.createElement('i'), land = document.createElement('span'), name = document.createElement('small'), points = document.createElement('b');
      el.className = 'tag'; dot.style.background = SEATS[seat].color; el.append(dot, land, name, points);
      el.onclick = () => this.onPick(seat);
      this.root.append(el);
      this.tags.set(seat, t = { el, land, name, points, key: '' });
    }
    return t;
  }

  private label(players: Player[], mine: number) {
    const cam = this.rig.cam, eng = this.scene.getEngine(), w = eng.getRenderWidth(), h = eng.getRenderHeight(), k = this.scene.getEngine().getRenderingCanvas()!.clientWidth / w;
    const on = new Set<number>(), M = this.scene.getTransformMatrix(), view = cam.viewport.toGlobal(w, h);
    const show = (seat: number, land: string, name: string, points: number, at: { x: number; z: number }, away: boolean, near: number) => {
      this.at.set(at.x, this.terrain.heightAt(at.x, at.z) + 45, at.z);
      const d = Vector3.Distance(cam.position, this.at), p = Vector3.Project(this.at, Matrix.IdentityReadOnly, M, view);
      if (d < near || p.z < 0 || p.z > 1 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) return;
      const t = this.tag(seat), key = `${land}/${name}/${points}${away}`;
      on.add(seat);
      if (t.key !== key) { t.key = key; t.land.textContent = landName(seat, land); t.name.textContent = name; t.points.textContent = String(points); t.el.classList.toggle('away', away); }
      t.el.style.transform = `translate(-50%, -100%) translate(${(p.x * k).toFixed(1)}px, ${(p.y * k).toFixed(1)}px)`;
      t.el.style.zIndex = String(Math.round(4000 - d / 3));
    };
    for (const p of players) show(p.seat, p.land, p.name, p.points, SEATS[p.seat], !p.here, 160);
    if (this.session.seat >= 0) show(this.session.seat, this.session.land, this.session.name, mine, SEATS[this.session.seat], false, 700);
    for (const [seat, t] of this.tags) t.el.classList.toggle('hidden', !on.has(seat));
  }
}

