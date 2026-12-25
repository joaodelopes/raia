import { Color3, DynamicTexture, Material, Matrix, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3, VertexBuffer } from '@babylonjs/core';
import { RESOURCES, type Resource } from '../sim/data';
import { RES_ICON } from './icons';

export type Sign = Resource | 'gente' | 'parado' | 'estrago';
const NAMES: Sign[] = [...RESOURCES, 'gente', 'parado', 'estrago'];
const MOST = 16;

const svg = (body: string) => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" width="24" height="24">${body}</svg>`;
const DRAW: Record<Sign, string> = {
  ...RES_ICON,
  gente: svg('<circle cx="12" cy="8" r="4.4" fill="#e8b48a" stroke="#6b3d1c" stroke-width="1.3"/><path d="M3.8 21.5c0-5 3.400-8 8.200-8s8.200 3 8.200 8Z" fill="#3a6fd0" stroke="#22407c" stroke-width="1.300"/><path d="M5.500 6.200c2-3.800 11-3.800 13 0Z" fill="#e2b64a" stroke="#8a5a1c" stroke-width="1.200"/>'),
  estrago: svg('<path d="m12.500 9.500 3 3-9.500 9.500a2.100 2.100 0 0 1-3-3Z" fill="#b9793f" stroke="#6b3d1c" stroke-width="1.200"/><path d="M8.500 6.500c3-3.500 7.500-4.500 11-2l-2.500 1.500 1.500 2 3.500 3-3.500 3.500-3-3-1.500.500-4-4Z" fill="#8f9aa6" stroke="#3d4650" stroke-width="1.200" stroke-linejoin="round"/>'),
  parado: svg('<path d="M4 6h8l-8 9h8M14.500 12h5.500l-5.500 7H20" fill="none" stroke="#3b4a8c" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>')
};

/**
 * O que falta a uma oficina parada, num balão por cima do telhado: a mercadoria que não há, gente que lá trabalhe, ou o
 * descanso que o jogador lhe mandou fazer. O martelo diz que há estragos por arranjar. Fica lá enquanto durar, a balançar devagar.
 */
export class Signs {
  private pool: { m: Mesh; id: number; what: Sign | null; t: number; x: number; y: number; z: number }[] = [];
  private tpl: Mesh; private time = 0; private size = 3;

  constructor(private scene: Scene) {
    const n = NAMES.length, S = 128, t = new DynamicTexture('faltas', { width: S * n, height: S }, scene, true), c = t.getContext() as CanvasRenderingContext2D;
    c.clearRect(0, 0, S * n, S);
    NAMES.forEach((name, i) => {
      const x = i * S + S / 2, rest = name === 'parado', disc = (r: number, fill: string, tip: number) => {
        c.fillStyle = fill; c.beginPath(); c.arc(x, 58, r, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(x - tip, 98); c.lineTo(x, 98 + tip * 1.7); c.lineTo(x + tip, 98); c.fill();
      };
      disc(53, '#3a1a10', 16); disc(49, rest ? '#7f8cc4' : '#e8402a', 11);
      c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(x, 58, 39, 0, Math.PI * 2); c.fill();
      const mark = () => {
        if (rest) return;
        // Um ponto de exclamação ao canto: falta.
        c.fillStyle = '#3a1a10'; c.beginPath(); c.arc(x + 38, 24, 21, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ffcf33'; c.beginPath(); c.arc(x + 38, 24, 17, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#3a1a10'; c.fillRect(x + 35, 12, 6.5, 14); c.fillRect(x + 35, 29.500, 6.500, 6);
      };
      mark();
      const img = new Image(58, 58);
      img.onload = () => { c.drawImage(img, x - 29, 29, 58, 58); mark(); t.update(); };
      img.src = `data:image/svg+xml,${encodeURIComponent(DRAW[name])}`;
    });
    t.hasAlpha = true; t.update();
    const mat = new StandardMaterial('falta', scene);
    mat.diffuseTexture = t; mat.useAlphaFromDiffuseTexture = true; mat.transparencyMode = Material.MATERIAL_ALPHABLEND;
    mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black(); mat.emissiveTexture = t; mat.emissiveColor = new Color3(0.92, 0.92, 0.92);
    mat.disableLighting = true; mat.fogEnabled = false; mat.backFaceCulling = false;
    this.tpl = MeshBuilder.CreatePlane('falta', { size: 1, updatable: true }, scene);
    this.tpl.material = mat; this.tpl.setEnabled(false);
  }

  /** O que falta a este edifício (null: nada), com o balão em (x, y, z). */
  set(id: number, what: Sign | null, x = 0, y = 0, z = 0) {
    let e = this.pool.find(p => p.id === id);
    if (!what) { if (e) e.what = null; return; }
    if (!e) {
      e = this.pool.find(p => !p.what && p.t <= 0);
      if (!e) {
        if (this.pool.length >= MOST) return;
        const m = this.tpl.clone('falta'); m.makeGeometryUnique(); m.billboardMode = Mesh.BILLBOARDMODE_ALL; m.isPickable = false; m.renderingGroupId = 1;
        this.pool.push(e = { m, id, what: null, t: 0, x, y, z });
      }
      e.id = id; e.t = 0;
    }
    if (e.what !== what) {
      const i = NAMES.indexOf(what), n = NAMES.length;
      e.m.setVerticesData(VertexBuffer.UVKind, [i / n, 0, (i + 1) / n, 0, (i + 1) / n, 1, i / n, 1]);
      e.what = what;
    }
    e.x = x; e.y = y; e.z = z;
  }

  /** `away`: some tudo por uns segundos (a meio de uma cena). */
  sync(dt: number, radius: number, away = false) {
    this.time += dt; this.size = Math.max(2.3, Math.min(13, radius * 0.03));
    for (const e of this.pool) {
      e.t = Math.max(0, Math.min(1, e.t + (e.what && !away ? dt / 0.35 : -dt / 0.2)));
      e.m.setEnabled(e.t > 0);
      if (!e.t) { if (!e.what) e.id = -1; continue; }
      const a = e.t, s = this.size * Math.max(0.01, e.what ? 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2 : a), bob = Math.sin(this.time * 2.2 + e.id * 1.7);
      e.m.scaling.set(s, s, 1); e.m.position.set(e.x, e.y + s * (0.55 + bob * 0.05), e.z); e.m.rotation.z = Math.sin(this.time * 1.3 + e.id) * 0.06;
    }
  }

  /** O edifício do balão que está debaixo deste ponto do ecrã (px da página). */
  at(sx: number, sy: number, reach: number): number | null {
    const cam = this.scene.activeCamera, eng = this.scene.getEngine(), r = eng.getRenderingCanvas()?.getBoundingClientRect();
    if (!cam || !r) return null;
    const W = eng.getRenderWidth(), H = eng.getRenderHeight(), T = this.scene.getTransformMatrix(), view = cam.viewport.toGlobal(W, H);
    const px = (p: Vector3) => { const q = Vector3.Project(p, Matrix.IdentityReadOnly, T, view); return { x: r.left + (q.x * r.width) / W, y: r.top + (q.y * r.height) / H, z: q.z }; };
    let best: number | null = null, least = 1;
    for (const e of this.pool) {
      if (!e.what || e.t < 0.5) continue;
      const c = px(e.m.position), top = px(e.m.position.add(new Vector3(0, this.size / 2, 0))), d = Math.hypot(c.x - sx, c.y - sy) / Math.max(reach, Math.abs(c.y - top.y) * 1.1);
      if (c.z > 0 && c.z < 1 && d < least) { least = d; best = e.id; }
    }
    return best;
  }
}
