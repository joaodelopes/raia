import { Scene, PointerEventTypes, Mesh, Vector3, ArcRotateCamera } from '@babylonjs/core';
import { Game, GameState } from '../sim/game';
import { BUILDINGS, BuildingType } from '../sim/data';
import { Terrain } from '../terrain';
import { insidePoly } from '../vegetation';
import { BuildZone } from './zone';
import { GameView } from './view';
import { TownLife } from './townlife';
import { Birds, Butterflies } from './birds';
import { Flags } from '../flags';
import { Hud } from './hud';
import { store } from '../store';
import { tk, t } from '../i18n';
import type { Settlement } from '../settlement';
import type { Look } from '../look';
import type { Roads } from '../roads';
import type { Vegetation } from '../vegetation';

const SAVE_KEY = 'raia.save.v1';
const STEP = 0.1; // passo fixo da simulação (s)

/** Junta simulação, desenho e interface; trata de toques, gravação e do relógio do jogo. */
export function startGame(scene: Scene, cam: ArcRotateCamera, terrain: Terrain, marvao: Settlement, others: Settlement[], look: Look, roads: Roads, veg?: Vegetation) {
  const castle = { x: marvao.summit.x, z: marvao.summit.z };
  // Castela fica a nascente: as incursões entram pelo bordo este do mapa, à latitude de Marvão.
  const raidSpawn = { x: terrain.xMax - 250, z: marvao.summit.z - 400 };
  const towns = [marvao, ...others];
  const ground = {
    slope: (x: number, z: number) => terrain.slopeAt(x, z),
    inBounds: (x: number, z: number) => x > terrain.xMin + 50 && x < terrain.xMax - 50 && z > terrain.zMin + 50 && z < terrain.zMax - 50,
    // Constrói-se até junto às muralhas e às casas do arrabalde, não só fora de um grande círculo.
    blocked: (x: number, z: number, r: number) => towns.some(s => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + 300
        && (insidePoly(s.wall, x, z, r + 7) || s.outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + 8) ** 2)
          || s.gates.some(g => Math.hypot(g.x + g.ox * 8 - x, g.z + g.oz * 8 - z) < r + 9)))
      || roads.trunkNear(x, z, r * 0.8 + 4)
      || (terrain.water ? terrain.water.distToWater(x, z) < r * 0.6 : false)
  };
  let saved: GameState | undefined;
  try { const raw = store.get(SAVE_KEY); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  const game = new Game(castle, raidSpawn, ground, saved);
  const view = new GameView(scene, terrain, game, marvao.summit, look, roads, veg);
  view.pads.clearance = (x, z) => {
    let d = Infinity;
    for (const s of towns) {
      if (Math.hypot(x - s.center.x, z - s.center.z) > s.radius + 400) continue;
      for (const o of s.outer) d = Math.min(d, Math.hypot(o.x - x, o.z - z) - 7);
      for (let i = 0, j = s.wall.length - 1; i < s.wall.length; j = i++) {
        const a = s.wall[i], b = s.wall[j], dx = b.x - a.x, dz = b.z - a.z;
        const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(x - a.x - u * dx, z - a.z - u * dz) - 2);
      }
    }
    return d;
  };
  const zone = new BuildZone(scene, terrain, game);
  // Vida nas vilas e no céu: gente nas ruas e cegonhas a planar.
  const townLife = new TownLife(scene, roads, look, towns);
  const flags = new Flags(scene, look, towns.flatMap(s => s.flags));
  const butterflies = new Butterflies(scene, terrain);
  const birds = new Birds(scene, terrain, towns.map(s => s.summit));

  let speed = 1, acc = 0;
  let placingType: BuildingType | null = null;
  let ghost: Mesh | null = null;
  let ghostPos: { x: number; z: number } | null = null;
  let ghostRot = 0;

  const save = () => store.set(SAVE_KEY, game.serialize());

  const stopPlacing = () => { if (ghost) view.disposeGhost(ghost); ghost = null; placingType = null; ghostPos = null; zone.hide(); hud.placing(null); };
  const startPlacing = (type: BuildingType) => {
    stopPlacing();
    placingType = type;
    ghost = view.ghost(type);
    ghost.setEnabled(false);
    zone.show(type);
    hud.placing(type, game.affordable(BUILDINGS[type].cost) ? undefined : 'cost');
    hud.select(null);
  };
  /** Constrói onde está o fantasma; com `again` fica pronto para pôr outro igual. */
  const build = (again = false) => {
    if (!placingType || !ghostPos) return;
    const type = placingType, r = game.place(type, ghostPos.x, ghostPos.z, ghostRot);
    if (typeof r === 'string') { hud.toast(tk('e_' + r), 'bad'); return; }
    stopPlacing();
    save();
    if (again) startPlacing(type);
  };
  const hud = new Hud(game, {
    onPick: startPlacing,
    onConfirm: () => build(),
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onSpeed(v) { speed = v; },
    onNewGame() { store.remove(SAVE_KEY); location.reload(); }
  });

  /** Leva o fantasma para o sítio bom mais próximo do ponto tocado. */
  const moveGhost = (x: number, z: number, mouse: boolean) => {
    if (!ghost || !placingType) return;
    const spot = game.findSpot(placingType, x, z);
    ghostPos = spot;
    const p = spot ?? { x, z };
    ghostRot = view.facing(p.x, p.z);
    ghost.setEnabled(true);
    ghost.position.set(p.x, view.seatBuilding(placingType, p.x, p.z, ghostRot), p.z);
    ghost.rotation.y = ghostRot;
    const err = spot ? game.canPlace(placingType, p.x, p.z) : 'none';
    view.setGhostValid(ghost, err === null);
    hud.placing(placingType, err, mouse);
  };

  const pickGround = () => {
    const r = scene.createPickingRay(scene.pointerX, scene.pointerY, null, cam);
    return terrain.raycast(r.origin, r.direction);
  };

  scene.onPointerObservable.add(info => {
    const ev = info.event as PointerEvent, mouse = ev.pointerType === 'mouse';
    if (info.type === PointerEventTypes.POINTERTAP) {
      if (ev.button > 0) { if (ev.button === 2) stopPlacing(); return; }
      const p = pickGround();
      if (!p) return;
      if (!placingType) { hud.select(view.buildingAt(p.x, p.z)); return; }
      // Com rato, um clique constrói; com o dedo, o primeiro toque escolhe e o segundo no mesmo sítio confirma.
      const again = !mouse && ghostPos && Math.hypot(p.x - ghostPos.x, p.z - ghostPos.z) < BUILDINGS[placingType].footprint;
      if (!again) moveGhost(p.x, p.z, mouse);
      if (mouse || again) build(ev.shiftKey);
    } else if (info.type === PointerEventTypes.POINTERMOVE && placingType && mouse && !ev.buttons) {
      const p = pickGround();
      if (p) moveGhost(p.x, p.z, true);
    }
  });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') { stopPlacing(); hud.select(null); }
    if (e.key === 'Enter' && placingType) hud.cb.onConfirm();
    if (e.key === ' ') { speed = speed ? 0 : 1; hud.setSpeed(speed); e.preventDefault(); }
    if (e.key === 'b' || e.key === 'B') hud.toggleMenu();
  });

  const name = (type: BuildingType) => tk('b_' + type);
  const handleEvents = () => {
    for (const e of game.drainEvents()) {
      switch (e.kind) {
        case 'raidIncoming': hud.toast(t('ev_raid', { n: e.strength }), 'bad'); break;
        case 'raidRepelled': hud.toast(t('ev_repelled', { n: e.lost }), 'good'); break;
        case 'raidWon': hud.toast(e.targetType === 'castelo' ? t('ev_lostCastle') : t('ev_lost', { b: name(e.targetType) }), 'bad'); break;
        case 'built': hud.toast(t('ev_built', { b: name(e.type) }), 'good'); break;
        case 'recruited': hud.toast(t('ev_recruit', { n: e.soldiers })); break;
        case 'hunger': hud.toast(t('ev_hunger'), 'bad'); break;
      }
    }
  };

  let hudTimer = 0, saveTimer = 0;
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.25, scene.getEngine().getDeltaTime() / 1000);
    acc += dt * speed;
    let n = 0;
    while (acc >= STEP && n++ < 40) { game.step(STEP); acc -= STEP; }
    view.sync(dt * (speed ? 1 : 0));
    const sc = Math.max(1.0, Math.min(2.2, cam.radius / 110));
    townLife.sync(dt * (speed ? 1 : 0), sc);
    flags.sync(dt * (speed ? 1 : 0));
    butterflies.sync(dt * (speed ? 1 : 0), cam.target, cam.radius);
    birds.sync(dt * (speed ? 1 : 0), Math.max(1, Math.min(2, cam.radius / 260)));
    if ((hudTimer += dt) > 0.25) { hudTimer = 0; hud.update(); handleEvents(); }
    if ((saveTimer += dt) > 20) { saveTimer = 0; save(); }
  });
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);

  // Atalho para testes e depuração.
  (window as unknown as { raiaGame: unknown }).raiaGame = { game, view, hud, setSpeed: (v: number) => { speed = v; hud.setSpeed(v); }, focus: (x: number, z: number) => cam.target.copyFrom(new Vector3(x, terrain.heightAt(x, z), z)) };
  return game;
}
