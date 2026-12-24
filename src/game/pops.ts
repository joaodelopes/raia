import { Color3, Color4, DynamicTexture, Material, Mesh, ParticleSystem, Scene, StandardMaterial, Vector3, VertexBuffer, MeshBuilder } from '@babylonjs/core';
import { hour, onHour } from '../daylight';
import { RESOURCES } from '../sim/data';
import { RES_ICON, TALK_ICON } from './icons';

/** Nuvem de desenho animado: bolas brancas com a sombra por baixo e recorte nítido. */
export function puffTexture(scene: Scene): DynamicTexture {
  const S = 128, t = new DynamicTexture('nuvemTex', { width: S, height: S }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, S, S);
  const balls: [number, number, number][] = [[64, 70, 36], [38, 74, 23], [90, 74, 24], [50, 48, 25], [80, 46, 24], [64, 90, 24]];
  const draw = (dx: number, dy: number, k: number, style: string) => {
    ctx.fillStyle = style;
    for (const [x, y, r] of balls) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r * k, 0, Math.PI * 2); ctx.fill(); }
  };
  draw(0, 0, 1, 'rgba(176,170,188,1)');
  draw(-2, -5, 0.9, 'rgba(226,222,230,1)');
  draw(-5, -10, 0.7, 'rgba(255,255,255,1)');
  t.hasAlpha = true;
  t.update();
  return t;
}

/** Tom de todo o fumo e pó: de noite o luar apaga-lhe o branco. */
export const smokeTone = new Color4(1, 1, 1, 1);
onHour(() => { const n = hour.night; smokeTone.set(1 - 0.56 * n, 1 - 0.46 * n, 1 - 0.2 * n, 1); });

/** Baforadas de pó: um anel de nuvens que salta para fora quando um edifício fica pronto. */
export class Puffs {
  private ps: ParticleSystem;
  private queue: { x: number; y: number; z: number; r: number; n: number; of: number }[] = [];
  private ang = 0;

  constructor(scene: Scene, readonly tex: DynamicTexture) {
    const ps = new ParticleSystem('poeira_obra', 240, scene);
    ps.particleTexture = tex; ps.textureMask = smokeTone;
    ps.emitter = new Vector3(0, 0, 0);
    ps.emitRate = 0;
    ps.minLifeTime = 0.8; ps.maxLifeTime = 1.4;
    ps.minEmitPower = 3.5; ps.maxEmitPower = 6;
    ps.color1 = new Color4(1, 0.93, 0.78, 0.95); ps.color2 = new Color4(0.96, 0.86, 0.7, 0.9); ps.colorDead = new Color4(1, 0.95, 0.85, 0);
    ps.minSize = 1; ps.maxSize = 1;
    ps.addSizeGradient(0, 1.2, 2); ps.addSizeGradient(0.35, 3.2, 4.6); ps.addSizeGradient(1, 1.6, 2.4);
    ps.addDragGradient(0, 0.1); ps.addDragGradient(1, 0.9);
    ps.gravity = new Vector3(0, 0.8, 0);
    ps.minInitialRotation = -0.6; ps.maxInitialRotation = 0.6;
    ps.minAngularSpeed = -0.8; ps.maxAngularSpeed = 0.8;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.startPositionFunction = (_m, pos) => {
      const b = this.queue[0];
      if (!b) { pos.set(0, -1000, 0); return; }
      this.ang = ((b.of - b.n) / b.of) * Math.PI * 2 + Math.random() * 0.3;
      pos.set(b.x + Math.cos(this.ang) * b.r, b.y + 0.5 + Math.random() * 0.8, b.z + Math.sin(this.ang) * b.r);
      if (--b.n <= 0) this.queue.shift();
    };
    ps.startDirectionFunction = (_m, dir) => dir.set(Math.cos(this.ang), 0.25 + Math.random() * 0.3, Math.sin(this.ang));
    ps.start();
    this.ps = ps;
  }

  ring(x: number, y: number, z: number, r: number, n = 22) {
    if (this.queue.length > 8) return;
    this.queue.push({ x, y, z, r, n, of: n });
    this.ps.manualEmitCount = Math.max(0, this.ps.manualEmitCount) + n;
  }
}

const ICONS = { ...RES_ICON, ...TALK_ICON };
export type IconName = keyof typeof ICONS;
const LIFE = 1.9;

/** Balões com o que cada oficina acabou de produzir: saltam por cima do telhado, sobem e desaparecem. */
export class ResourcePops {
  private pool: { m: Mesh; t: number; x: number; y: number; z: number }[] = [];
  private tpl: Mesh;
  private names: IconName[] = [...RESOURCES, 'soldado', 'lar', 'coracao', 'nota'];

  constructor(scene: Scene) {
    const n = this.names.length, S = 128;
    const t = new DynamicTexture('baloes', { width: S * n, height: S }, scene, true);
    const ctx = t.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, S * n, S);
    this.names.forEach((name, i) => {
      const cx = i * S + S / 2;
      ctx.beginPath(); ctx.arc(cx, 60, 50, 0, Math.PI * 2); ctx.fillStyle = '#5a3418'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx - 14, 100); ctx.lineTo(cx, 124); ctx.lineTo(cx + 14, 100); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, 60, 43, 0, Math.PI * 2); ctx.fillStyle = '#f8e7bd'; ctx.fill();
      const img = new Image(60, 60); // o mesmo desenho da barra de recursos
      img.onload = () => { ctx.drawImage(img, cx - 30, 30, 60, 60); t.update(); };
      img.src = `data:image/svg+xml,${encodeURIComponent(ICONS[name])}`;
    });
    t.hasAlpha = true;
    t.update();
    const mat = new StandardMaterial('balao', scene);
    mat.diffuseTexture = t; mat.useAlphaFromDiffuseTexture = true;
    mat.transparencyMode = Material.MATERIAL_ALPHABLEND;
    mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black();
    mat.emissiveTexture = t; mat.emissiveColor = new Color3(0.86, 0.86, 0.86);
    mat.disableLighting = true; mat.fogEnabled = false; mat.backFaceCulling = false;
    this.tpl = MeshBuilder.CreatePlane('balao', { size: 1, updatable: true }, scene);
    this.tpl.material = mat;
    this.tpl.setEnabled(false);
  }

  pop(name: IconName, x: number, y: number, z: number) {
    let e = this.pool.find(p => p.t >= LIFE);
    if (!e) {
      if (this.pool.length >= 24) return;
      const m = this.tpl.clone('balao');
      m.makeGeometryUnique();
      m.billboardMode = Mesh.BILLBOARDMODE_ALL;
      m.isPickable = false; m.renderingGroupId = 1;
      e = { m, t: LIFE, x, y, z };
      this.pool.push(e);
    }
    const i = this.names.indexOf(name), n = this.names.length;
    e.m.setVerticesData(VertexBuffer.UVKind, [i / n, 0, (i + 1) / n, 0, (i + 1) / n, 1, i / n, 1]);
    Object.assign(e, { t: 0, x, y, z });
    e.m.setEnabled(true);
  }

  sync(dt: number, radius: number) {
    const size = Math.max(2.2, Math.min(9, radius * 0.03));
    for (const e of this.pool) {
      if (e.t >= LIFE) continue;
      e.t += dt;
      if (e.t >= LIFE) { e.m.setEnabled(false); continue; }
      // salta (passa do tamanho e volta), sobe devagar e encolhe no fim
      const a = Math.min(1, e.t / 0.32), s = a < 1 ? 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2 : 1;
      const out = Math.max(0, Math.min(1, (LIFE - e.t) / 0.3));
      const wob = Math.sin(e.t * 7) * 0.06 * Math.exp(-e.t);
      e.m.scaling.set(size * s * out * (1 + wob), size * s * out * (1 - wob), 1);
      e.m.position.set(e.x, e.y + size * (0.6 + e.t * 0.45), e.z);
    }
  }
}
