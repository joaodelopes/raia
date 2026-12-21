import { ArcRotateCamera, Scene, Vector3, Animation, CubicEase, EasingFunction } from '@babylonjs/core';
import { Terrain } from './terrain';

/**
 * Câmara de estratégia: arrastar com um dedo/botão esquerdo move o mapa,
 * pinça/roda faz zoom, botão direito roda. A câmara nunca sai do mapa nem entra no chão.
 */
export function createRtsCamera(scene: Scene, canvas: HTMLCanvasElement, terrain: Terrain, target: Vector3): ArcRotateCamera {
  const cam = new ArcRotateCamera('cam', -Math.PI / 2 + 0.5, 1.0, 280, target.clone(), scene);
  cam.attachControl(true, false, 0); // botão 0 = mover (pan)
  cam.lowerRadiusLimit = 35;
  cam.upperRadiusLimit = 2600;
  cam.lowerBetaLimit = 0.35;
  cam.upperBetaLimit = 1.25;
  cam.panningAxis = new Vector3(1, 0, 1);
  cam.mapPanning = true;
  cam.panningInertia = 0.85;
  cam.inertia = 0.85;
  cam.wheelDeltaPercentage = 0.02;
  cam.pinchDeltaPercentage = 0.004;
  cam.minZ = 2;
  cam.maxZ = 9000;
  cam.angularSensibilityX = 1500;
  cam.angularSensibilityY = 1500;

  // Sensibilidade do arrastar proporcional ao zoom, para o mapa "seguir o dedo".
  scene.onBeforeRenderObservable.add(() => {
    cam.panningSensibility = 4000 / cam.radius;
    const tg = cam.target;
    tg.x = Math.max(terrain.xMin + 200, Math.min(terrain.xMax - 200, tg.x));
    tg.z = Math.max(terrain.zMin + 200, Math.min(terrain.zMax - 200, tg.z));
    const gy = terrain.heightAt(tg.x, tg.z);
    tg.y += (gy - tg.y) * 0.15;
    // Evita atravessar montes entre a câmara e o alvo.
    const p = cam.position;
    const ground = terrain.heightAt(p.x, p.z) + Math.min(25, 6 + cam.radius * 0.1);
    if (p.y < ground) cam.beta = Math.max(cam.lowerBetaLimit!, cam.beta - 0.02);
  });
  return cam;
}

export function flyTo(cam: ArcRotateCamera, target: Vector3, radius = 300) {
  const ease = new CubicEase(); ease.setEasingMode(EasingFunction.EASINGMODE_EASEINOUT);
  Animation.CreateAndStartAnimation('flyT', cam, 'target', 60, 90, cam.target.clone(), target, 0, ease);
  Animation.CreateAndStartAnimation('flyR', cam, 'radius', 60, 90, cam.radius, radius, 0, ease);
}

export function rotate(cam: ArcRotateCamera, delta: number) {
  const ease = new CubicEase();
  Animation.CreateAndStartAnimation('rot', cam, 'alpha', 60, 24, cam.alpha, cam.alpha + delta, 0, ease);
}
