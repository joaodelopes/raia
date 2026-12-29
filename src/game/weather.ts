import { Color4, DynamicTexture, ParticleSystem, Vector3, type Scene } from '@babylonjs/core';
import { seen } from '../season-look';

type Kind = 'petala' | 'folha' | 'neve' | 'chuva';
const DRAW: Record<Kind, (c: CanvasRenderingContext2D) => void> = {
  petala: c => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(16, 3); c.bezierCurveTo(30, 10, 26, 27, 16, 29); c.bezierCurveTo(6, 27, 2, 10, 16, 3); c.fill(); },
  folha: c => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(16, 1); c.quadraticCurveTo(29, 14, 16, 31); c.quadraticCurveTo(3, 14, 16, 1); c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(16, 4); c.lineTo(16, 30); c.stroke(); },
  neve: c => { const g = c.createRadialGradient(16, 16, 2, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(0.55, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); },
  chuva: c => { const g = c.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.9)'); c.fillStyle = g; c.fillRect(9, 0, 14, 32); }
};
/** Quantas há no ar, tamanho (m, com a câmara a 120 m), segundos a cair e cores. */
const LOOK: Record<Kind, { n: number; size: number; life: number; fall: number; drift: number; a: Color4; b: Color4 }> = {
  petala: { n: 110, size: 1, life: 7, fall: 0.07, drift: 0.1, a: new Color4(1, 0.78, 0.86, 1), b: new Color4(1, 0.97, 0.95, 1) },
  folha: { n: 210, size: 1.5, life: 6, fall: 0.085, drift: 0.12, a: new Color4(0.95, 0.62, 0.12, 1), b: new Color4(0.72, 0.26, 0.1, 1) },
  neve: { n: 900, size: 1.45, life: 6, fall: 0.1, drift: 0.045, a: new Color4(1, 1, 1, 1), b: new Color4(0.9, 0.95, 1, 0.9) },
  chuva: { n: 1300, size: 0.75, life: 0.7, fall: 0.6, drift: 0.05, a: new Color4(0.86, 0.94, 1, 0.8), b: new Color4(0.74, 0.86, 1, 0.6) }
};

/** O que anda no ar em cada estação, sempre à volta do que a câmara está a ver: pétalas, folhas, neve e chuva. */
export class Weather {
  private sets = new Map<Kind, ParticleSystem>(); private time = 0;
  constructor(private scene: Scene, private high: boolean) {}

  private make(kind: Kind): ParticleSystem {
    const L = LOOK[kind], cap = Math.round(L.n * (this.high ? 1 : 0.6)), p = new ParticleSystem(`ar_${kind}`, cap, this.scene), tx = new DynamicTexture(`ar_${kind}`, 32, this.scene, false);
    DRAW[kind](tx.getContext() as CanvasRenderingContext2D); tx.update(); tx.hasAlpha = true;
    p.particleTexture = tx; p.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    p.color1 = L.a; p.color2 = L.b; p.colorDead = new Color4(L.b.r, L.b.g, L.b.b, 0);
    p.minLifeTime = L.life * 0.8; p.maxLifeTime = L.life * 1.2; p.gravity = Vector3.Zero(); p.minEmitPower = 0.8; p.maxEmitPower = 1.25;
    if (kind === 'chuva') p.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    if (kind === 'folha' || kind === 'petala') { p.minInitialRotation = 0; p.maxInitialRotation = 6.28; p.minAngularSpeed = -2.6; p.maxAngularSpeed = 2.6; }
    p.emitter = new Vector3(); p.emitRate = 0; p.start();
    this.sets.set(kind, p);
    return p;
  }

  /** `rain`: há de chover agora (boa chuva, ou inverno na planície). `dt` = 0 com o jogo parado. */
  sync(dt: number, target: Vector3, radius: number, rain: boolean) {
    this.time += dt;
    const w = seen.w, near = radius < 700 ? 1 : 0, showers = w[3] * (1 - Math.min(1, seen.snow * 4)) * (Math.sin(this.time / 11) > 0.1 ? 1 : 0);
    const want: Record<Kind, number> = { petala: w[0], folha: w[2], neve: Math.min(1, Math.max(0, seen.snow - 0.2) * 1.5) * (0.45 + 0.55 * Math.max(0, Math.sin(this.time / 17 + 1))), chuva: Math.max(rain ? 1 : 0, showers) };
    const S = radius / 120, full = { wide: radius * 0.95, tall: radius * 0.62 };
    for (const kind of Object.keys(LOOK) as Kind[]) {
      const k = want[kind] * near;
      let p = this.sets.get(kind);
      if (!p) { if (k < 0.05) continue; p = this.make(kind); }
      const L = LOOK[kind], big = kind === 'folha' || kind === 'petala' ? 0.7 : 1, wide = full.wide * big, tall = full.tall * big; // (uma pétala colada à câmara tapava meia casa)
      p.updateSpeed = Math.min(dt, 0.05) / Math.max(0.01, this.scene.getAnimationRatio()); // (num soluço do ecrã, nada salta)
      p.emitRate = k < 0.05 ? 0 : (k * p.getCapacity()) / L.life;
      (p.emitter as Vector3).copyFrom(target);
      p.minEmitBox.set(-wide, tall * 0.05, -wide); p.maxEmitBox.set(wide, tall, wide);
      p.direction1.set(-radius * L.drift, -radius * L.fall, -radius * L.drift * 0.4); p.direction2.set(radius * L.drift * 0.35, -radius * L.fall * 0.8, radius * L.drift * 0.5);
      p.minSize = L.size * S * 0.7; p.maxSize = L.size * S * 1.25;
      if (kind === 'chuva') { p.minScaleX = p.maxScaleX = 1.2; p.minScaleY = p.maxScaleY = 7; }
    }
  }
}
