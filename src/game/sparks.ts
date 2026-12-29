import { Color4, DynamicTexture, ParticleSystem, Scene, Vector3 } from '@babylonjs/core';

/** Efeitos de trabalho: faíscas da bigorna, lascas de lenha e de cortiça, pó e lascas de pedra, torrões de terra, palha dos alvos. */
export type Fx = 'faiscas' | 'lascas' | 'cortica' | 'pedra' | 'terra' | 'palha';

interface Burst { x: number; y: number; z: number; n: number }

interface FxDef {
  n: number; cap: number; add?: boolean;
  c1: [number, number, number, number]; c2: [number, number, number, number]; dead: [number, number, number, number];
  size: [number, number]; life: [number, number]; power: [number, number];
  d1: [number, number, number]; d2: [number, number, number]; g: number;
  dust?: number; // além das lascas, uma nuvem de pó (partículas grandes e lentas)
}

const DEFS: Record<Fx, FxDef> = {
  faiscas: { n: 14, cap: 300, add: true, c1: [1, 0.9, 0.45, 1], c2: [1, 0.55, 0.12, 1], dead: [0.7, 0.15, 0, 0], size: [0.12, 0.26], life: [0.25, 0.55], power: [2.5, 5], d1: [-1, 1.6, -1], d2: [1, 3.5, 1], g: -9.8 },
  lascas: { n: 10, cap: 240, c1: [0.98, 0.82, 0.55, 1], c2: [0.82, 0.62, 0.38, 1], dead: [0.7, 0.52, 0.32, 0], size: [0.18, 0.32], life: [0.5, 0.8], power: [1.6, 3], d1: [-1, 1.5, -1], d2: [1, 2.8, 1], g: -9.8 },
  cortica: { n: 9, cap: 240, c1: [0.82, 0.45, 0.26, 1], c2: [0.62, 0.36, 0.2, 1], dead: [0.5, 0.3, 0.18, 0], size: [0.18, 0.32], life: [0.5, 0.8], power: [1.5, 2.8], d1: [-1, 1.5, -1], d2: [1, 2.8, 1], g: -9.8 },
  pedra: { n: 6, cap: 300, c1: [0.86, 0.84, 0.8, 1], c2: [0.66, 0.64, 0.6, 1], dead: [0.6, 0.58, 0.55, 0], size: [0.1, 0.22], life: [0.45, 0.7], power: [1.5, 3], d1: [-1, 1.2, -1], d2: [1, 2.4, 1], g: -9.8, dust: 5 },
  palha: { n: 8, cap: 160, c1: [0.98, 0.86, 0.45, 1], c2: [0.86, 0.68, 0.3, 1], dead: [0.8, 0.62, 0.3, 0], size: [0.12, 0.26], life: [0.45, 0.75], power: [1, 2.2], d1: [-1, 0.8, -1], d2: [1, 2.2, 1], g: -8 },
  terra: { n: 6, cap: 200, c1: [0.62, 0.42, 0.26, 1], c2: [0.48, 0.32, 0.2, 1], dead: [0.45, 0.3, 0.2, 0], size: [0.12, 0.24], life: [0.4, 0.65], power: [1.2, 2.4], d1: [-0.8, 1.2, -0.8], d2: [0.8, 2.4, 0.8], g: -9.8, dust: 2 }
};

export class WorkFx {
  private sys = new Map<string, { ps: ParticleSystem; queue: Burst[] }>();

  constructor(scene: Scene) {
    const tex = dotTexture(scene);
    const make = (name: string, d: Omit<FxDef, 'n'>) => {
      const ps = new ParticleSystem(`fx_${name}`, d.cap, scene);
      ps.particleTexture = tex;
      ps.emitter = new Vector3(0, -1000, 0);
      ps.emitRate = 0;
      ps.minSize = d.size[0]; ps.maxSize = d.size[1];
      ps.minLifeTime = d.life[0]; ps.maxLifeTime = d.life[1];
      ps.minEmitPower = d.power[0]; ps.maxEmitPower = d.power[1];
      ps.direction1 = new Vector3(...d.d1); ps.direction2 = new Vector3(...d.d2);
      ps.gravity = new Vector3(0, d.g, 0);
      ps.color1 = new Color4(...d.c1); ps.color2 = new Color4(...d.c2); ps.colorDead = new Color4(...d.dead);
      ps.blendMode = d.add ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
      ps.minAngularSpeed = -6; ps.maxAngularSpeed = 6;
      const queue: Burst[] = [];
      // cada partícula nasce no sítio do golpe que a pediu
      ps.startPositionFunction = (_m, pos) => {
        const b = queue[0];
        if (!b) { pos.set(0, -1000, 0); return; }
        pos.set(b.x + (Math.random() - 0.5) * 0.25, b.y, b.z + (Math.random() - 0.5) * 0.25);
        if (--b.n <= 0) queue.shift();
      };
      ps.start();
      this.sys.set(name, { ps, queue });
    };
    for (const [k, d] of Object.entries(DEFS) as [Fx, FxDef][]) {
      make(k, d);
      if (d.dust) {
        make(`${k}_po`, {
          cap: 200, c1: [0.9, 0.84, 0.74, 0.5], c2: [0.8, 0.74, 0.64, 0.35], dead: [0.85, 0.8, 0.72, 0],
          size: [0.7, 1.5], life: [0.9, 1.6], power: [0.3, 0.8], d1: [-0.7, 0.5, -0.7], d2: [0.7, 1.1, 0.7], g: 0.15
        });
      }
    }
  }

  /** Um golpe em (x, y, z): solta as partículas desse ofício. */
  burst(fx: Fx, x: number, y: number, z: number) {
    const d = DEFS[fx];
    const emit = (name: string, n: number) => {
      const s = this.sys.get(name);
      if (!s || s.queue.length > 12) return;
      s.queue.push({ x, y, z, n });
      s.ps.manualEmitCount = Math.max(0, s.ps.manualEmitCount) + n;
    };
    emit(fx, d.n);
    if (d.dust) emit(`${fx}_po`, d.dust);
  }
}

function dotTexture(scene: Scene) {
  const t = new DynamicTexture('fxTex', { width: 32, height: 32 }, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  t.hasAlpha = true;
  t.update();
  return t;
}
