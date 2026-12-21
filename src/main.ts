import { Engine, Scene } from '@babylonjs/core';
import { setupLook } from './look';
import { createTerrainMaterial } from './terrainMaterial';
import { setBuilderQuality } from './builder';
import { Terrain } from './terrain';
import { Vegetation } from './vegetation';
import { buildSettlement, SettlementDef } from './settlement';
import { createRtsCamera, flyTo, rotate } from './camera';
import { applyI18n, getLang, setLang, t } from './i18n';
import { registerSW } from 'virtual:pwa-register';
import { startGame } from './game/play';

type Quality = 'high' | 'low';
const params = new URLSearchParams(location.search);
const isPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const quality: Quality = (params.get('q') as Quality) || (localStorage.getItem('raia.q') as Quality) || (isPhone ? 'low' : 'high');

const SETTLEMENTS: SettlementDef[] = [
  { id: 'marvao', name: 'Marvão', lon: -7.377, lat: 39.394, wallDrop: 40, castleAtHighEnd: true, outerHouses: 14, seed: 7, townBearing: 160, reachAhead: 330, reachBehind: 45, reachSide: 95 },
  { id: 'cvide', name: 'Castelo de Vide', lon: -7.4565, lat: 39.417, wallDrop: 22, castleAtHighEnd: false, outerHouses: 260, seed: 11, townBearing: 90, reachAhead: 150, reachBehind: 60, reachSide: 80 }
];

const $ = (id: string) => document.getElementById(id)!;

async function main() {
  applyI18n();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const engine = new Engine(canvas, quality === 'high', { stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') }, true);
  engine.setHardwareScalingLevel(quality === 'high' ? 1 / Math.min(devicePixelRatio, 1.5) : 1.25);

  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  const high = quality === 'high';
  const look = setupLook(scene, high);
  setBuilderQuality(high);

  const terrain = (await Terrain.load(import.meta.env.BASE_URL)).decimate(high ? 1 : 2);
  const tmesh = terrain.build(scene);
  tmesh.material?.dispose();
  tmesh.material = createTerrainMaterial(scene, high);
  look.addReceiver(tmesh);

  const towns = SETTLEMENTS.map(d => buildSettlement(scene, terrain, d));
  // Dentro das muralhas o chão é calçada de granito e terra batida.
  for (const tw of towns) terrain.paintPolygon(tw.wall, [0.1, 0.32, 0.3]);
  for (const tw of towns) { look.addCaster(tw.mesh); look.addReceiver(tw.mesh); }

  const veg = new Vegetation(scene, terrain, {
    density: quality === 'high' ? 0.6 : 0.3,
    chunkSize: 500,
    detail: high ? 2 : 1,
    nearDist: high ? 520 : 320,
    exclusions: [],
    walls: towns.map(s => s.wall),
    villages: towns.map(s => ({ x: s.center.x, z: s.center.z }))
  });
  // A vegetação é criada depois do primeiro frame: assim o mapa aparece logo e as árvores entram a seguir.
  scene.onAfterRenderObservable.addOnce(() => {
    veg.build();
    for (const c of veg.casters) look.addCaster(c);
    $('trees').textContent = veg.count.toLocaleString();
  });

  const marvao = towns[0];
  const cam = createRtsCamera(scene, canvas, terrain, marvao.summit);
  look.attachCamera(cam);
  const cullDist = high ? 4200 : 2600;
  scene.onBeforeRenderObservable.add(() => veg.cull(cam.target, cullDist + cam.radius * 0.5));

  // Interface
  $('go-marvao').onclick = () => flyTo(cam, towns[0].summit, 300);
  $('rot-l').onclick = () => rotate(cam, -Math.PI / 4);
  $('rot-r').onclick = () => rotate(cam, Math.PI / 4);

  startGame(scene, cam, terrain, towns[0], towns.slice(1), look, veg);
  $('lang').onclick = () => setLang(getLang() === 'pt' ? 'en' : 'pt');
  const qBtn = $('quality');
  const showQ = () => (qBtn.textContent = `${t('quality')}: ${t(quality)}`);
  showQ();
  qBtn.onclick = () => { localStorage.setItem('raia.q', quality === 'high' ? 'low' : 'high'); location.reload(); };
  $('loading').remove();

  let acc = 0;
  engine.runRenderLoop(() => {
    scene.render();
    if ((acc += engine.getDeltaTime()) > 500) {
      acc = 0;
      $('fps').textContent = `${engine.getFps().toFixed(0)} fps`;
    }
  });
  addEventListener('resize', () => engine.resize());
  (window as unknown as { raia: unknown }).raia = { engine, scene, cam, terrain, veg, towns };

  registerSW({ immediate: true, onOfflineReady() { const el = $('offline'); el.hidden = false; setTimeout(() => (el.hidden = true), 4000); } });
}

main().catch(err => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = String(err);
});
