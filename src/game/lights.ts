import { Color3, Constants, DynamicTexture, Mesh, MeshBuilder, Scene, StandardMaterial, VertexData, type ArcRotateCamera } from '@babylonjs/core';
import { hour } from '../daylight';
import type { Look } from '../look';

/** Uma luz: onde está a chama, até onde alumia o chão (m) e o tamanho do halo (0 = só a poça no chão). */
export interface Light { x: number; y: number; z: number; reach: number; halo: number; /** Lume a tremer. */ fire?: boolean }
const WARM = new Color3(1, 0.58, 0.2), N = 10, MOST = 90;

/**
 * As luzes da noite: um halo em cada chama e, no chão, uma poça de luz quente assente no relevo. Não são luzes a
 * sério (custavam caro a todos os materiais): somam cor por cima do que já lá está, em dois desenhos.
 */
export class Lights {
  private halo: Mesh; private buf = new Float32Array(16 * MOST); private list: Light[] = [];
  private pools?: Mesh; private mat: StandardMaterial; private glow: StandardMaterial; private time = 0;

  constructor(private scene: Scene, look: Look, private ground: (x: number, z: number) => number) {
    const S = 64, tex = new DynamicTexture('halo', { width: S, height: S }, scene, true), ctx = tex.getContext() as CanvasRenderingContext2D, g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.16, 'rgba(255,205,110,.75)'); g.addColorStop(0.45, 'rgba(255,150,50,.2)'); g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.clearRect(0, 0, S, S); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); tex.hasAlpha = true; tex.update();
    const light = (name: string) => { const m = new StandardMaterial(name, scene); m.disableLighting = true; m.diffuseColor = m.specularColor = Color3.Black(); m.alphaMode = Constants.ALPHA_ADD; m.fogEnabled = false; m.backFaceCulling = false; m.disableDepthWrite = true; look.uninked(m); return m; };
    const m = this.mat = light('luz_no_chao'); m.emissiveColor = WARM; m.zOffset = -8;
    const h = this.glow = light('halo'); h.emissiveColor = Color3.White(); h.emissiveTexture = tex; h.opacityTexture = tex;
    this.halo = MeshBuilder.CreatePlane('halos', { size: 1 }, scene);
    this.halo.material = h; this.halo.isPickable = false; this.halo.alwaysSelectAsActiveMesh = true; this.halo.setEnabled(false);
    this.halo.thinInstanceSetBuffer('matrix', this.buf, 16, false); this.halo.thinInstanceCount = 1;
  }

  /** Troca as luzes todas (mudaram os candeeiros, as casas ou o chão). */
  set(lights: Light[]) {
    this.list = lights.filter(l => l.halo > 0).slice(0, MOST);
    this.pools?.dispose(); this.pools = undefined;
    if (!lights.length) return;
    const pos: number[] = [], col: number[] = [], idx: number[] = [], nor: number[] = [];
    for (const l of lights) {
      const at = pos.length / 3;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1, x = l.x + u * l.reach, z = l.z + v * l.reach, k = Math.max(0, 1 - Math.hypot(u, v));
        pos.push(x, this.ground(x, z) + 0.34, z); nor.push(0, 1, 0); col.push(1, 1, 1, k * k * (3 - 2 * k) * (l.fire ? 0.5 : 0.4));
        if (i < N && j < N) { const q = at + j * (N + 1) + i; idx.push(q, q + 1, q + N + 1, q + 1, q + N + 2, q + N + 1); }
      }
    }
    const vd = new VertexData(); vd.positions = pos; vd.normals = nor; vd.colors = col; vd.indices = idx;
    const m = this.pools = new Mesh('luz_no_chao', this.scene);
    vd.applyToMesh(m); m.hasVertexAlpha = true; m.material = this.mat; m.isPickable = false; m.setEnabled(false);
  }

  sync(dt: number, cam: ArcRotateCamera) {
    this.time += dt;
    const n = hour.night, on = n > 0.02;
    if (this.pools && this.pools.isEnabled() !== on) this.pools.setEnabled(on);
    if (this.halo.isEnabled() !== (on && this.list.length > 0)) this.halo.setEnabled(on && this.list.length > 0);
    if (!on) return;
    this.mat.alpha = this.glow.alpha = n;
    // Ao longe os halos crescem um pouco, para a vila se ver acesa. Cada um está sempre de frente para a câmara.
    const far = Math.max(1, Math.min(2.4, cam.radius / 130)), v = cam.getViewMatrix().m, b = this.buf;
    this.list.forEach((l, i) => {
      const s = l.halo * far * (l.fire ? 0.9 + 0.1 * Math.sin(this.time * 11 + l.x) * Math.sin(this.time * 7.3 + l.z) : 0.97 + 0.03 * Math.sin(this.time * 5 + l.x * 3)), o = i * 16;
      b[o] = v[0] * s; b[o + 1] = v[4] * s; b[o + 2] = v[8] * s; b[o + 3] = 0;
      b[o + 4] = v[1] * s; b[o + 5] = v[5] * s; b[o + 6] = v[9] * s; b[o + 7] = 0;
      b[o + 8] = v[2]; b[o + 9] = v[6]; b[o + 10] = v[10]; b[o + 11] = 0;
      b[o + 12] = l.x; b[o + 13] = l.y; b[o + 14] = l.z; b[o + 15] = 1;
    });
    this.halo.thinInstanceCount = this.list.length; this.halo.thinInstanceBufferUpdated('matrix');
  }
}
