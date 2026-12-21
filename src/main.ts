import { Engine, Scene, Color3, Color4, HemisphericLight, DirectionalLight, Vector3 } from '@babylonjs/core';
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
  const haze = new Color3(0.8, 0.85, 0.9);
  scene.clearColor = new Color4(haze.r, haze.g, haze.b, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = haze;
  scene.fogDensity = quality === 'high' ? 0.00016 : 0.00026;
  scene.skipPointerMovePicking = true;

  const hemi = new HemisphericLight('ceu', new Vector3(0, 1, 0), scene);
  hemi.diffuse = new Color3(0.85, 0.88, 0.95);
  hemi.groundColor = new Color3(0.45, 0.38, 0.3);
  hemi.intensity = 0.75;
  const sun = new DirectionalLight('sol', new Vector3(0.5, -0.75, -0.45), scene);
  sun.diffuse = new Color3(1, 0.95, 0.85);
  sun.intensity = 0.9;

  const terrain = (await Terrain.load(import.meta.env.BASE_URL)).decimate(quality === 'high' ? 1 : 2);
  const tmesh = terrain.build(scene);
  const tm = tmesh.material as import('@babylonjs/core').StandardMaterial;
  tm.disableLighting = true;           // o sombreado já vem "cozido" nas cores
  tm.emissiveColor = Color3.White();

  const towns = SETTLEMENTS.map(d => buildSettlement(scene, terrain, d));

  const veg = new Vegetation(scene, terrain, {
    density: quality === 'high' ? 0.6 : 0.3,
    chunkSize: 700,
    exclusions: towns.map(s => ({ x: s.center.x, z: s.center.z, r: s.radius })),
    villages: towns.map(s => ({ x: s.center.x, z: s.center.z }))
  });
  // A vegetação é criada depois do primeiro frame: assim o mapa aparece logo e as árvores entram a seguir.
  scene.onAfterRenderObservable.addOnce(() => { veg.build(); $('trees').textContent = veg.count.toLocaleString(); });

  const marvao = towns[0];
  const cam = createRtsCamera(scene, canvas, terrain, marvao.summit);
  const cullDist = quality === 'high' ? 4200 : 2600;
  scene.onBeforeRenderObservable.add(() => veg.cull(cam.position, cullDist + cam.radius));

  // Interface
  $('go-marvao').onclick = () => flyTo(cam, towns[0].summit, 650);
  $('rot-l').onclick = () => rotate(cam, -Math.PI / 4);
  $('rot-r').onclick = () => rotate(cam, Math.PI / 4);

  startGame(scene, cam, terrain, towns[0], towns.slice(1));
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
