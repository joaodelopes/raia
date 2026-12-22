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
import { castleDistance, wallDistance, type Settlement } from '../settlement';
import { CELL, keyOf, type Cell, type Lot } from '../sim/grid';
import type { Look } from '../look';
import type { Roads } from '../roads';
import type { Vegetation } from '../vegetation';

const SAVE_KEY = 'raia.save.v3', OLD_KEY = 'raia.save.v2'; // (a gravação antiga passa para a grelha ao abrir)
const STEP = 0.1; // passo fixo da simulação (s)

/** Junta simulação, desenho e interface; trata de toques, gravação e do relógio do jogo. */
export function startGame(scene: Scene, rig: RtsCamera, terrain: Terrain, marvao: Settlement, others: Settlement[], look: Look, roads: Roads, veg: Vegetation, settings: HudSettings) {
  const cam = rig.cam;
  // Castela fica a nascente: as incursões avistam-se a 1300 m da Câmara, a uns minutos de marcha.
  const east = Math.atan2(marvao.summit.z - 400 - marvao.hall.z, terrain.xMax - marvao.hall.x);
  const raidSpawn = { x: marvao.hall.x + Math.cos(east) * 1300, z: marvao.hall.z + Math.sin(east) * 1300 };
  const towns = [marvao, ...others];
  const near = (s: Settlement, x: number, z: number) => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + 300;
  const ground = {
    slope: (x: number, z: number) => terrain.slopeAt(x, z),
    inBounds: (x: number, z: number) => x > terrain.xMin + 50 && x < terrain.xMax - 50 && z > terrain.zMin + 50 && z < terrain.zMax - 50,
    height: (x: number, z: number) => terrain.heightAt(x, z),
    blocked: (x: number, z: number, r: number) => others.some(s => near(s, x, z)
        && (insidePoly(s.wall, x, z, r + 7) || s.outer.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + 8) ** 2)))
      || (terrain.water ? terrain.water.distToWater(x, z) < r : false),
    trail: (x: number, z: number, r: number) => roads.trail(x, z, r),
    // Por onde vão passar as muralhas e o castelo não se constrói mais nada.
    reserved: (x: number, z: number, r: number) => near(marvao, x, z) && (castleDistance(marvao, x, z) < r + 5 || wallDistance(marvao, x, z) < r + 4),
    streets: roads.streets,
    site: (type: BuildingType, k: number) => marvao.stages[type as 'castelo' | 'muralha'][k] ?? marvao.hall
  };
  let saved: GameState | undefined;
  try { const raw = store.get(SAVE_KEY) ?? store.get(OLD_KEY); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  const game = new Game(marvao.hall, raidSpawn, ground, saved);
  const view = new GameView(scene, terrain, game, marvao, look, roads, veg);
  view.pads.clearance = (x, z) => {
    let d = Infinity;
    for (const s of towns) if (near(s, x, z)) d = Math.min(d, wallDistance(s, x, z) - 2, ...s.outer.map(o => Math.hypot(o.x - x, o.z - z) - 7));
    return near(marvao, x, z) ? Math.min(d, castleDistance(marvao, x, z) - 4) : d;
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
  /** Lote onde se vai construir ('marcado' nas obras com sítio certo). */
  let spot: Lot | 'marcado' | null = null;
  /** Último ponto apontado, e a rotação escolhida pelo jogador (null = virado para a rua). */
  let aim: { x: number; z: number; mouse: boolean } | null = null;
  let turned: number | null = null, facing = 0;
  /** Encaixe que já está à vista (não se refaz enquanto o rato anda no mesmo lote). */
  let shown = '';
  /** Ferramenta de estradas: fazer ou apagar, e o quadrado onde a estrada começa. */
  let roadTool: 'make' | 'erase' | null = null;
  let anchor: Cell | null = null;
  let drawing: { fresh: boolean } | null = null;

  /** A recomeçar: já não se grava por cima. */
  let over = false;
  const save = () => { if (!over) store.set(SAVE_KEY, game.serialize()); };

  const stopPlacing = () => {
    if (ghost) view.disposeGhost(ghost);
    ghost = null; placingType = null; spot = null; aim = null; turned = null; shown = '';
    roadTool = null; anchor = null; drawing = null; rig.drawing = false;
    zone.hide(); view.showStage(null); hud.placing(null); rig.setCursor('grab');
  };
  /** A grelha acompanha a câmara enquanto se constrói. */
  const showGrid = () => {
    const kind = roadTool ? 'rua' : placingType && !BUILDINGS[placingType].stages ? placingType : null;
    if (kind) zone.show(kind, cam.target.x, cam.target.z, 90 + cam.radius * 0.75);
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
      spot = 'marcado';
      hud.placing(type, err);
      return;
    }
    ghost = view.ghost(type);
    ghost.setEnabled(false);
    showGrid();
    rig.setCursor('crosshair');
    hud.placing(type, game.affordable(BUILDINGS[type].cost) ? undefined : 'cost');
  };
  /** Constrói onde está o fantasma; com `again` fica pronto para pôr outro igual. */
  const build = (again = false) => {
    if (!placingType || !spot) return;
    const type = placingType, keep = turned, r = spot === 'marcado' ? game.place(type, 0, 0) : game.build(spot);
    if (typeof r === 'string') { hud.toast(tk('e_' + r), 'bad'); return; }
    stopPlacing();
    save();
    if (again) { startPlacing(type); turned = keep; }
  };
  const home = () => rig.flyTo(new Vector3(marvao.hall.x, terrain.heightAt(marvao.hall.x, marvao.hall.z), marvao.hall.z), 150);
  const hud = new Hud(game, {
    onPick: startPlacing,
    onRoad: mode => startRoad(mode),
    onTurn: () => turnGhost(),
    onConfirm: () => build(),
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onPause(id) { const b = game.s.buildings.find(q => q.id === id); if (b) b.paused = !b.paused; },
    onSpeed(v) { speed = v; },
    onNewGame() { over = true; store.remove(SAVE_KEY); store.remove(OLD_KEY); location.reload(); },
    onRotate: d => rig.rotate((d * Math.PI) / 4),
    onZoom: f => rig.zoomBy(f),
    onHome: home,
    onRaid() { const r = game.s.raids[0]; if (r) rig.flyTo(new Vector3(r.x, terrain.heightAt(r.x, r.z), r.z), 220); }
  }, settings);
  /** Pausa enquanto uma janela pede atenção; depois volta à velocidade que estava. */
  const setSpeed = (v: number) => { speed = v; hud.setSpeed(v); };

  /** Encaixa o fantasma no lote bom mais próximo do ponto apontado, e mostra a rua que se vai fazer até ele. */
  const moveGhost = (x: number, z: number, mouse: boolean) => {
    if (!ghost || !placingType) return;
    aim = { x, z, mouse };
    const good = game.findSpot(placingType, x, z, 45, turned ?? undefined), lot = good ?? game.fit(placingType, x, z, turned ?? facing);
    const key = [!!good, lot.i, lot.j, lot.r, mouse, game.version, game.affordable(BUILDINGS[placingType].cost)].join();
    if (key === shown) return;
    shown = key;
    const road = good && game.link(good);
    spot = road ? good : null;
    facing = lot.r;
    ghost.setEnabled(true);
    ghost.position.set(lot.x, view.seatBuilding(placingType, lot.x, lot.z, lot.rot), lot.z);
    ghost.rotation.y = lot.rot;
    const err = !good ? 'none' : !road ? 'noway' : game.check(good);
    zone.mark(road ?? [], err === null || err === 'cost');
    view.setGhostValid(ghost, err === null);
    hud.placing(placingType, err, mouse);
  };
  /** Roda o edifício um quarto de volta. */
  const turnGhost = () => {
    if (!ghost || !placingType) return;
    turned = (facing + 1) % 4;
    if (aim) moveGhost(aim.x, aim.z, aim.mouse);
  };

  // ---------- Estradas à mão ----------

  const startRoad = (mode: 'make' | 'erase') => {
    stopPlacing();
    hud.select(null);
    roadTool = mode; rig.drawing = true;
    showGrid();
    rig.setCursor('crosshair');
    hud.roadBar(mode);
  };
  /** Mostra a estrada do começo até ao quadrado apontado (ou só esse quadrado). */
  const roadPreview = (c: Cell) => {
    const p = game.roadPlan(anchor ?? c, c);
    if (roadTool === 'erase') { zone.mark(p.cells.filter(k => game.streets.has(k)), false); return p; }
    zone.mark(p.cells, p.ok);
    hud.roadBar('make', p.ok ? null : game.cellError('rua', p.cells.find(k => !game.streets.has(k) && game.cellError('rua', k) !== null) ?? keyOf(...c)));
    return p;
  };
  const roadEnd = (c: Cell) => {
    const p = roadPreview(c);
    if (roadTool === 'erase') {
      const e = game.unpave(p.cells);
      if (e && e !== 'none') hud.toast(tk('e_' + e), 'bad');
    } else if (!p.ok) { hud.toast(t('noRoad'), 'bad'); return false; } else game.pave(p.cells);
    save();
    zone.mark([], true);
    return true;
  };
  /** Carregar e arrastar faz logo a estrada; com cliques, o primeiro começa e cada um dos seguintes acrescenta um troço. */
  const roadDown = (c: Cell) => { drawing = { fresh: !anchor }; anchor ??= c; roadPreview(c); };
  const roadUp = (c: Cell) => {
    if (!drawing || !anchor) return;
    const { fresh } = drawing, moved = c[0] !== anchor[0] || c[1] !== anchor[1];
    drawing = null;
    if (moved) { if (roadEnd(c)) anchor = fresh || roadTool === 'erase' ? null : c; else if (fresh) anchor = null; }
    else if (roadTool === 'erase') { roadEnd(c); anchor = null; } else if (!fresh) { anchor = null; roadPreview(c); }
  };

  const pickGround = () => {
    const r = scene.createPickingRay(scene.pointerX, scene.pointerY, null, cam);
    return terrain.raycast(r.origin, r.direction);
  };

  let hoverAt = 0;
  const cellHere = (): Cell | null => { const p = pickGround(); return p && game.grid.cellAt(p.x, p.z); };
  scene.onPointerObservable.add(info => {
    const ev = info.event as PointerEvent, mouse = ev.pointerType === 'mouse';
    if (roadTool) {
      if (rig.pinching || ev.isPrimary === false) { // dois dedos: é para mexer o mapa
        if (drawing) { if (drawing.fresh) anchor = null; drawing = null; zone.mark([], true); }
        return;
      }
      if (info.type === PointerEventTypes.POINTERDOWN && !ev.button) {
        const c = cellHere(); if (c) roadDown(c);
      } else if (info.type === PointerEventTypes.POINTERUP && !ev.button) { const c = cellHere(); if (c) roadUp(c); else drawing = null; }
      else if (info.type === PointerEventTypes.POINTERMOVE && (drawing || (mouse && !ev.buttons))) { const c = cellHere(); if (c) roadPreview(c); }
      else if (info.type === PointerEventTypes.POINTERTAP && ev.button === 2) { if (anchor) { anchor = null; zone.mark([], true); } else stopPlacing(); }
      return;
    }
    if (info.type === PointerEventTypes.POINTERTAP) {
      if (ev.button > 0) { if (ev.button === 2) stopPlacing(); return; }
      if (placingType && BUILDINGS[placingType].stages) return; // confirma-se na barra
      const p = pickGround();
      if (!p) return;
      if (!placingType) { hud.select(view.buildingAt(p.x, p.z)); return; }
      // Com rato, um clique constrói; com o dedo, o primeiro toque escolhe e o segundo no mesmo sítio confirma.
      const c = spot && spot !== 'marcado' && game.grid.center(spot.i, spot.j), hit = (q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z) < CELL * 1.5;
      const again = !mouse && c && (hit(c) || (!!aim && hit(aim)));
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
    if (e.key === 'r' || e.key === 'R') turnGhost();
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
    showGrid();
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
  (window as unknown as { raiaGame: unknown }).raiaGame = { game, view, hud, zone, setSpeed, startPlacing, startRoad, moveGhost, turnGhost, build, focus: (x: number, z: number) => cam.target.copyFrom(new Vector3(x, terrain.heightAt(x, z), z)) };
  return game;
}
