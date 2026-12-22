import { Scene, PointerEventTypes, Mesh, Vector3, ArcRotateCamera } from '@babylonjs/core';
import { Game, GameState, PlaceError } from '../sim/game';
import { BUILDINGS, BuildingType } from '../sim/data';
import { Terrain } from '../terrain';
import { GameView } from './view';
import { TownLife } from './townlife';
import { Birds, Butterflies } from './birds';
import { Flags } from '../flags';
import { Hud } from './hud';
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
    blocked: (x: number, z: number, r: number) => towns.some(s => Math.hypot(x - s.center.x, z - s.center.z) < s.radius + r)
      || roads.trunkNear(x, z, r * 0.7 + 3)
      || (terrain.water ? terrain.water.distToWater(x, z) < r * 0.6 : false)
  };
  let saved: GameState | undefined;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) saved = JSON.parse(raw); } catch { /* gravação estragada: começa de novo */ }
  const game = new Game(castle, raidSpawn, ground, saved);
  const view = new GameView(scene, terrain, game, marvao.summit, look, roads, veg);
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

  const save = () => { try { localStorage.setItem(SAVE_KEY, game.serialize()); } catch { /* sem espaço */ } };

  const stopPlacing = () => { ghost?.dispose(); ghost = null; placingType = null; ghostPos = null; hud.placing(false); };
  const hud = new Hud(game, {
    onPick(type) {
      stopPlacing();
      placingType = type;
      ghost = view.ghost(type);
      ghost.setEnabled(false);
      hud.placing(true);
      hud.select(null);
    },
    onConfirm() {
      if (!placingType || !ghostPos) return;
      const r = game.place(placingType, ghostPos.x, ghostPos.z, ghostRot);
      if (typeof r === 'string') { hud.toast(tk('e_' + r), 'bad'); return; }
      stopPlacing();
      save();
    },
    onCancel: stopPlacing,
    onDemolish(id) { game.demolish(id); save(); },
    onSpeed(v) { speed = v; },
    onNewGame() { localStorage.removeItem(SAVE_KEY); location.reload(); }
  });

  const moveGhost = (x: number, z: number) => {
    if (!ghost || !placingType) return;
    ghostPos = { x, z };
    // Edifícios virados para o castelo, como numa aldeia que cresce à volta dele.
    ghostRot = Math.atan2(castle.x - x, castle.z - z) + Math.PI / 2;
    ghost.setEnabled(true);
    ghost.position.set(x, view.seatBuilding(placingType, x, z, ghostRot), z);
    ghost.rotation.y = ghostRot;
    const err: PlaceError | null = game.canPlace(placingType, x, z);
    view.setGhostValid(ghost, err === null);
    hud.placing(true, err);
  };

  const pickGround = () => {
    const p = scene.pick(scene.pointerX, scene.pointerY, m => m.name === 'terrain');
    return p?.hit && p.pickedPoint ? p.pickedPoint : null;
  };

  scene.onPointerObservable.add(info => {
    if (info.type === PointerEventTypes.POINTERTAP) {
      const p = pickGround();
      if (!p) return;
      if (placingType) { moveGhost(p.x, p.z); return; }
      hud.select(view.buildingAt(p.x, p.z));
    } else if (info.type === PointerEventTypes.POINTERMOVE && placingType && (info.event as PointerEvent).pointerType === 'mouse') {
      const p = pickGround();
      if (p) moveGhost(p.x, p.z);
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
