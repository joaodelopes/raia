import { Scene, PointerEventTypes, Mesh, Vector3 } from '@babylonjs/core';
import { Game, GameState } from '../sim/game';
import { BUILDINGS, BuildingType } from '../sim/data';
import { Terrain } from '../terrain';
import { insidePoly } from '../vegetation';
import { BuildZone } from './zone';
import { GameView } from './view';
import { TownLife } from './townlife';
import { Birds, Butterflies } from './birds';
import { Flags } from '../flags';
import { Hud, type HudSettings } from './hud';
import { GOALS } from '../sim/goals';
import type { RtsCamera } from '../camera';
import { store } from '../store';
import { tk, t } from '../i18n';
import type { Settlement } from '../settlement';
import type { Look } from '../look';
import type { Roads } from '../roads';
import type { Vegetation } from '../vegetation';

const SAVE_KEY = 'raia.save.v2';
const STEP = 0.1; // passo fixo da simulação (s)

/** Junta simulação, desenho e interface; trata de toques, gravação e do relógio do jogo. */
export function startGame(scene: Scene, rig: RtsCamera, terrain: Terrain, marvao: Settlement, others: Settlement[], look: Look, roads: Roads, veg: Vegetation, settings: HudSettings) {
  const cam = rig.cam;
  // Castela fica a nascente: as incursões avistam-se a 1300 m da Câmara, a uns minutos de marcha.
  const east = Math.atan2(marvao.summit.z - 400 - marvao.hall.z, terrain.xMax - marvao.hall.x);
  const raidSpawn = { x: marvao.hall.x + Math.cos(east) * 1300, z: marvao.hall.z + Math.sin(east) * 1300 };
  const towns = [marvao, ...others];
  /** Distância (m) à linha da muralha de uma vila. */
  const toWall = (s: Settlement, x: number, z: number) => {
    let d = Infinity;
    for (let i = 0, j = s.wall.length - 1; i < s.wall.length; j = i++) {
      const a = s.wall[i], b = s.wall[j], dx = b.x - a.x, dz = b.z - a.z;
      const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - a.x - u * dx, z - a.z - u * dz));
    }
    return d;
  };
  /** Distância à cerca do castelo de Marvão (0 lá dentro). */
  const toCastle = (x: number, z: number) => {
    const c = marvao.castle, dx = x - c.x, dz = z - c.z;
    return Math.hypot(Math.max(0, Math.abs(dx * c.ax + dz * c.az) - c.hx), Math.max(0, Math.abs(dz * c.ax - dx * c.az) - c.hz));
  };
  const near = (s: Settlement, x: number, z: number) => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + 300;
  const ground = {
    slope: (x: number, z: number) => terrain.slopeAt(x, z),
    inBounds: (x: number, z: number) => x > terrain.xMin + 50 && x < terrain.xMax - 50 && z > terrain.zMin + 50 && z < terrain.zMax - 50,
    blocked: (x: number, z: number, r: number) => others.some(s => near(s, x, z)
        && (insidePoly(s.wall, x, z, r + 7) || s.outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + 8) ** 2)))
      || roads.trunkNear(x, z, r * 0.8 + 4)
      || (terrain.water ? terrain.water.distToWater(x, z) < r * 0.6 : false),
    // Por onde vão passar as muralhas e o castelo não se constrói mais nada.
    reserved: (x: number, z: number, r: number) => near(marvao, x, z)
      && (toCastle(x, z) < r + 9 || toWall(marvao, x, z) < r + 6 || marvao.gates.some(g => Math.hypot(g.x - x, g.z - z) < r + 16)),
    site: (type: BuildingType, k: number) => marvao.stages[type as 'castelo' | 'muralha'][k] ?? marvao.hall
  };
  let saved: GameState | undefined;
  try { const raw = store.get(SAVE_KEY); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  const game = new Game(marvao.hall, raidSpawn, ground, saved);
  const view = new GameView(scene, terrain, game, marvao, look, roads, veg);
  view.pads.clearance = (x, z) => {
    let d = Infinity;
    for (const s of towns) if (near(s, x, z)) d = Math.min(d, toWall(s, x, z) - 2, ...s.outer.map(o => Math.hypot(o.x - x, o.z - z) - 7));
    return near(marvao, x, z) ? Math.min(d, toCastle(x, z) - 4) : d;
  };
  const zone = new BuildZone(scene, terrain, game);
  // Vida nas vilas e no céu: gente nas ruas e cegonhas a planar.
  const townLife = new TownLife(scene, roads, look, towns);
  const flags = new Flags(scene, look, towns.flatMap(s => s.flags));
  view.onStage = s => flags.add(s.flags);
  const butterflies = new Butterflies(scene, terrain);
  const birds = new Birds(scene, terrain, towns.map(s => s.summit));

  let speed = 1, acc = 0;
  let placingType: BuildingType | null = null;
  let ghost: Mesh | null = null;
  let ghostPos: { x: number; z: number } | null = null;
  let ghostRot = 0;

  /** A recomeçar: já não se grava por cima. */
  let over = false;
  const save = () => { if (!over) store.set(SAVE_KEY, game.serialize()); };

  const stopPlacing = () => {
    if (ghost) view.disposeGhost(ghost);
    ghost = null; placingType = null; ghostPos = null;
    zone.hide(); view.showStage(null); hud.placing(null); rig.setCursor('grab');
  };
  const startPlacing = (type: BuildingType) => {
    stopPlacing();
    hud.select(null);
    placingType = type;
    if (BUILDINGS[type].stages) {
      // Castelo e muralhas: a câmara vai ao sítio e mostra como a fase vai ficar; falta só confirmar.
      const s = view.stage(type, game.count(type, false));
      const err = game.canPlace(type, 0, 0);
      if (s && err !== 'busy') { view.showStage(s); rig.flyTo(new Vector3(s.x, terrain.heightAt(s.x, s.z), s.z), Math.max(150, s.r * 2.6)); }
      ghostPos = { x: 0, z: 0 };
      hud.placing(type, err);
      return;
    }
    ghost = view.ghost(type);
    ghost.setEnabled(false);
    zone.show(type);
    rig.setCursor('crosshair');
    hud.placing(type, game.affordable(BUILDINGS[type].cost) ? undefined : 'cost');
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
  const home = () => rig.flyTo(new Vector3(marvao.hall.x, terrain.heightAt(marvao.hall.x, marvao.hall.z), marvao.hall.z), 150);
  const hud = new Hud(game, {
    onPick: startPlacing,
    onConfirm: () => build(),
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onPause(id) { const b = game.s.buildings.find(q => q.id === id); if (b) b.paused = !b.paused; },
    onSpeed(v) { speed = v; },
    onNewGame() { over = true; store.remove(SAVE_KEY); location.reload(); },
    onRotate: d => rig.rotate((d * Math.PI) / 4),
    onZoom: f => rig.zoomBy(f),
    onHome: home,
    onRaid() { const r = game.s.raids[0]; if (r) rig.flyTo(new Vector3(r.x, terrain.heightAt(r.x, r.z), r.z), 220); }
  }, settings);
  /** Pausa enquanto uma janela pede atenção; depois volta à velocidade que estava. */
  const setSpeed = (v: number) => { speed = v; hud.setSpeed(v); };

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

  let hoverAt = 0;
  scene.onPointerObservable.add(info => {
    const ev = info.event as PointerEvent, mouse = ev.pointerType === 'mouse';
    if (info.type === PointerEventTypes.POINTERTAP) {
      if (ev.button > 0) { if (ev.button === 2) stopPlacing(); return; }
      if (placingType && BUILDINGS[placingType].stages) return; // confirma-se na barra
      const p = pickGround();
      if (!p) return;
      if (!placingType) { hud.select(view.buildingAt(p.x, p.z)); return; }
      // Com rato, um clique constrói; com o dedo, o primeiro toque escolhe e o segundo no mesmo sítio confirma.
      const again = !mouse && ghostPos && Math.hypot(p.x - ghostPos.x, p.z - ghostPos.z) < BUILDINGS[placingType].footprint;
      if (!again) moveGhost(p.x, p.z, mouse);
      if (mouse || again) build(ev.shiftKey);
    } else if (info.type === PointerEventTypes.POINTERMOVE && placingType && mouse && !ev.buttons) {
      if (BUILDINGS[placingType].stages) return;
      const p = pickGround();
      if (p) moveGhost(p.x, p.z, true);
    } else if (info.type === PointerEventTypes.POINTERMOVE && mouse && !ev.buttons && performance.now() - hoverAt > 80) {
      hoverAt = performance.now();
      const p = pickGround();
      rig.setCursor(p && view.buildingAt(p.x, p.z) !== null ? 'pointer' : 'grab');
    }
  });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !hud.closeModal()) { stopPlacing(); hud.select(null); }
    if (hud.modalOpen) return;
    if (e.key === 'Enter' && placingType) hud.cb.onConfirm();
    if (e.key === ' ') { setSpeed(speed ? 0 : 1); e.preventDefault(); }
    if (e.key === 'b' || e.key === 'B') hud.toggleMenu();
  });

  const name = (type: BuildingType) => tk('b_' + type);
  const handleEvents = () => {
    for (const e of game.drainEvents()) {
      switch (e.kind) {
        case 'raidIncoming': hud.toast(t('ev_raid', { n: e.strength }), 'bad'); break;
        case 'raidRepelled': hud.toast(t('ev_repelled', { n: e.lost }), 'good'); break;
        case 'raidWon': hud.toast(e.targetType === 'camara' ? t('ev_lostHall') : t('ev_lost', { b: name(e.targetType) }), 'bad'); break;
        case 'built': hud.toast(t('ev_built', { b: name(e.type) }), 'good'); break;
        case 'recruited': hud.toast(t('ev_recruit', { n: e.soldiers })); break;
        case 'goal': hud.toast(t('ev_goal', { g: tk('g_' + GOALS[e.index].id) }), 'gold'); break;
        case 'victory': setSpeed(0); hud.victory(() => setSpeed(1)); break;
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
    townLife.sync(dt * (speed ? 1 : 0), sc, game.s.settlers);
    flags.sync(dt * (speed ? 1 : 0));
    butterflies.sync(dt * (speed ? 1 : 0), cam.target, cam.radius);
    birds.sync(dt * (speed ? 1 : 0), Math.max(1, Math.min(2, cam.radius / 260)));
    if ((hudTimer += dt) > 0.25) { hudTimer = 0; hud.update(); handleEvents(); }
    if ((saveTimer += dt) > 20) { saveTimer = 0; save(); }
  });
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);

  // Jogo novo: a abertura explica o que se quer, com o relógio parado.
  if (!saved && !new URLSearchParams(location.search).has('novo')) { setSpeed(0); hud.intro(() => setSpeed(1)); }

  // Atalho para testes e depuração.
  (window as unknown as { raiaGame: unknown }).raiaGame = { game, view, hud, setSpeed, startPlacing, build, focus: (x: number, z: number) => cam.target.copyFrom(new Vector3(x, terrain.heightAt(x, z), z)) };
  return game;
}
