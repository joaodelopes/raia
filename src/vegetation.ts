import { Mesh, Matrix, Quaternion, Vector3, Scene } from '@babylonjs/core';
import { Builder, v, RGB } from './builder';
import { Terrain, smoothstep } from './terrain';
import { fbm, Rng } from './noise';

/** Espécies da Raia em S. Mamede. Modelos de poucos polígonos, desenhados por instâncias. */
type Species = 'sobreiro' | 'azinheira' | 'oliveira' | 'castanheiro' | 'esteva' | 'rocha';

function model(sp: Species, scene: Scene, sd: number): Mesh {
  const b = new Builder();
  switch (sp) {
    case 'sobreiro': {
      // Sobreiro: tronco descortiçado cor de tijolo, ramos abertos e copa larga em várias massas.
      b.cylinder(v(0, 1.1, 0), 0.75, 2.2, [0.66, 0.28, 0.14], 7, 0.8);
      b.cylinder(v(0.5, 2.8, 0.2), 0.45, 1.8, [0.44, 0.38, 0.32], 6, 0.6);
      b.cylinder(v(-0.6, 2.7, -0.3), 0.4, 1.6, [0.44, 0.38, 0.32], 6, 0.6);
      b.puff(v(0.6, 4.5, 0.3), v(5.2, 2.9, 4.8), [0.16, 0.3, 0.1], [0.42, 0.58, 0.22], sd);
      b.puff(v(-1.5, 4.1, -0.9), v(3.8, 2.4, 3.6), [0.16, 0.3, 0.1], [0.4, 0.56, 0.2], sd);
      b.puff(v(1.6, 4.0, -1.4), v(3.2, 2.1, 3.0), [0.16, 0.3, 0.1], [0.44, 0.6, 0.24], sd);
      break;
    }
    case 'azinheira': {
      b.cylinder(v(0, 1.2, 0), 0.6, 2.4, [0.4, 0.36, 0.31], 7, 0.7);
      b.puff(v(0, 4.1, 0), v(5.2, 3.8, 5.2), [0.16, 0.28, 0.12], [0.38, 0.52, 0.24], sd);
      b.puff(v(1.2, 3.5, 0.9), v(3.0, 2.4, 3.0), [0.16, 0.28, 0.12], [0.4, 0.54, 0.26], sd);
      break;
    }
    case 'oliveira': {
      b.cylinder(v(0.1, 0.8, 0), 0.6, 1.6, [0.42, 0.37, 0.3], 6, 0.75);
      b.puff(v(0, 2.5, 0), v(3.4, 2.2, 3.2), [0.3, 0.4, 0.22], [0.54, 0.66, 0.38], 1);
      b.puff(v(0.7, 2.9, 0.4), v(2.0, 1.6, 2.0), [0.3, 0.4, 0.22], [0.56, 0.68, 0.4], 1);
      break;
    }
    case 'castanheiro': {
      b.cylinder(v(0, 2.3, 0), 0.9, 4.6, [0.36, 0.26, 0.18], 7, 0.6);
      b.puff(v(0, 7.2, 0), v(7.2, 6.2, 7.2), [0.14, 0.3, 0.08], [0.44, 0.66, 0.2], sd);
      b.puff(v(0.9, 9.8, 0.4), v(4.8, 4.2, 4.8), [0.2, 0.38, 0.1], [0.5, 0.72, 0.24], sd);
      b.puff(v(-1.8, 6.6, -1.0), v(3.6, 3.2, 3.6), [0.14, 0.3, 0.08], [0.42, 0.62, 0.2], sd);
      break;
    }
    case 'esteva': {
      // Esteva com flores brancas de pétalas grandes.
      b.puff(v(0, 0.6, 0), v(2.2, 1.3, 2.0), [0.18, 0.28, 0.12], [0.36, 0.5, 0.24], 1);
      for (let k = 0; k < 4; k++) b.blob(v(Math.cos(k * 1.7) * 0.7, 1.15, Math.sin(k * 1.7) * 0.6), v(0.35, 0.12, 0.35), [0.98, 0.97, 0.92], 0, 0);
      break;
    }
    case 'rocha': {
      b.blob(v(0, 0.4, 0), v(3.5, 2.2, 2.6), [0.6, 0.58, 0.54], 0.15, 1);
      b.blob(v(1.4, 0.3, 0.6), v(2.0, 1.6, 1.8), [0.54, 0.53, 0.5], 0.15, 1);
      b.puff(v(-1.2, 0.2, 0.8), v(1.6, 0.6, 1.4), [0.3, 0.42, 0.18], [0.45, 0.58, 0.25], 1); // musgo/erva junto à rocha
      break;
    }
  }
  const m = b.build(`m_${sp}`, scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

/** Versão leve para longe: uma só copa de poucos polígonos e um tronco simples. */
function liteModel(sp: Species, scene: Scene): Mesh {
  const b = new Builder();
  const trunk = (h: number, d: number, col: RGB) => b.cylinder(v(0, h / 2, 0), d, h, col, 5, 0.7);
  switch (sp) {
    case 'sobreiro': trunk(3, 0.8, [0.66, 0.28, 0.14]); b.puff(v(0, 4.3, 0), v(7, 3.4, 6.4), [0.16, 0.3, 0.1], [0.42, 0.58, 0.22], 1, 0); break;
    case 'azinheira': trunk(2.6, 0.7, [0.4, 0.36, 0.31]); b.puff(v(0, 4.0, 0), v(5.8, 4.2, 5.8), [0.16, 0.28, 0.12], [0.38, 0.52, 0.24], 1, 0); break;
    case 'oliveira': trunk(1.6, 0.6, [0.42, 0.37, 0.3]); b.puff(v(0, 2.6, 0), v(3.6, 2.5, 3.4), [0.3, 0.4, 0.22], [0.54, 0.66, 0.38], 1, 0); break;
    case 'castanheiro': trunk(5, 0.9, [0.36, 0.26, 0.18]); b.puff(v(0, 8, 0), v(7.6, 8, 7.6), [0.14, 0.3, 0.08], [0.44, 0.66, 0.2], 1, 0); break;
    case 'esteva': b.puff(v(0, 0.6, 0), v(2.2, 1.3, 2.0), [0.18, 0.28, 0.12], [0.36, 0.5, 0.24], 0, 0); break;
    case 'rocha': b.blob(v(0, 0.4, 0), v(3.5, 2.2, 2.6), [0.6, 0.58, 0.54], 0.15, 0); break;
  }
  const m = b.build(`l_${sp}`, scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

export interface Exclusion { x: number; z: number; r: number; }

export interface VegetationOptions {
  density: number;       // 1 = alta, 0.5 = telemóvel fraco
  chunkSize: number;     // metros
  detail: number;        // subdivisão das copas ao perto (2 = alta, 1 = telemóvel)
  nearDist: number;      // até onde se desenham as árvores completas (m)
  exclusions: Exclusion[];
  villages: { x: number; z: number }[]; // onde há olival à volta
}

/**
 * Coloca a vegetação por manchas realistas e agrupa-a em quadrículas,
 * para que o motor só desenhe as que estão à vista.
 */
export class Vegetation {
  chunks: Mesh[] = [];
  private pairs: { near: Mesh; far: Mesh }[] = [];
  count = 0;

  constructor(private scene: Scene, private terrain: Terrain, private opt: VegetationOptions) {}

  build() {
    const t = this.terrain, o = this.opt;
    const species: Species[] = ['sobreiro', 'azinheira', 'oliveira', 'castanheiro', 'esteva', 'rocha'];
    const bases = new Map<Species, Mesh>(species.map(s => [s, model(s, this.scene, o.detail)]));
    const lites = new Map<Species, Mesh>(species.map(s => [s, liteModel(s, this.scene)]));
    const cs = o.chunkSize;
    const nx = Math.ceil(t.meta.widthM / cs), nz = Math.ceil(t.meta.depthM / cs);
    const buckets = new Map<string, number[]>();
    const colorBuckets = new Map<string, number[]>();
    const add = (sp: Species, x: number, z: number, scale: number, rot: number) => {
      const cx = Math.floor((x - t.xMin) / cs), cz = Math.floor((z - t.zMin) / cs);
      const key = `${sp}:${cx}:${cz}`;
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      const y = t.heightAt(x, z) - 0.3;
      const S = scale * 1.6; // árvores um pouco exageradas para se lerem bem, como nos jogos do género
      const m = Matrix.Compose(new Vector3(S, S, S), Quaternion.RotationAxis(Vector3.Up(), rot), new Vector3(x, y, z));
      arr.push(...m.asArray());
      // Variação de cor por árvore (umas mais amarelas, outras mais escuras).
      const tint = 0.86 + rng.next() * 0.28, warm = (rng.next() - 0.5) * 0.12;
      let carr = colorBuckets.get(key);
      if (!carr) { carr = []; colorBuckets.set(key, carr); }
      carr.push(tint * (1 + warm), tint, tint * (1 - warm), 1);
      this.count++;
    };
    const excluded = (x: number, z: number) => o.exclusions.some(e => (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r);
    const range = t.meta.maxH - t.meta.minH;
    const rng = new Rng(1234);

    // 1) Montado, castinçal, mato e rochas numa grelha com desvio aleatório.
    const step = 26 / Math.sqrt(o.density);
    for (let z = t.zMin + step / 2; z < t.zMax; z += step) {
      for (let x = t.xMin + step / 2; x < t.xMax; x += step) {
        const px = x + rng.range(-0.45, 0.45) * step, pz = z + rng.range(-0.45, 0.45) * step;
        if (excluded(px, pz)) continue;
        const h = t.heightAt(px, pz) / range, s = t.slopeAt(px, pz);
        const cover = fbm(px / 700, pz / 700, 4, 21);    // manchas de montado vs clareiras/searas
        const r = rng.next();
        if (s > 0.55) { if (r < 0.35) add('rocha', px, pz, rng.range(0.8, 2.2), r * 40); continue; }
        if (s > 0.38) {
          if (r < 0.5) add('esteva', px, pz, rng.range(0.8, 1.5), r * 40);
          else if (r < 0.62) add('rocha', px, pz, rng.range(0.6, 1.6), r * 40);
          continue;
        }
        if (cover < 0.42) { if (r < 0.05) add('esteva', px, pz, rng.range(0.8, 1.3), r * 40); continue; }
        // Castanheiros na serra alta; sobreiros a meia encosta; azinheiras no baixo, mais seco.
        const pCast = smoothstep(0.62, 0.8, h);
        const pSob = smoothstep(0.15, 0.35, h) * (1 - pCast);
        const pick = rng.next();
        const sp: Species = pick < pCast ? 'castanheiro' : pick < pCast + pSob ? 'sobreiro' : 'azinheira';
        const dens = sp === 'castanheiro' ? 0.75 : 0.45 * smoothstep(0.42, 0.6, cover) + 0.15;
        if (r < dens) add(sp, px, pz, rng.range(0.75, 1.25), r * 50);
        else if (r < dens + 0.08) add('esteva', px, pz, rng.range(0.7, 1.2), r * 50);
      }
    }

    // 2) Olival em linhas à volta das vilas, em parcelas com orientação própria.
    for (const vil of o.villages) {
      for (let p = 0; p < 28 * o.density + 6; p++) {
        const ang = rng.next() * Math.PI * 2, dist = rng.range(250, 1100);
        const cx = vil.x + Math.cos(ang) * dist, cz = vil.z + Math.sin(ang) * dist;
        if (t.slopeAt(cx, cz) > 0.3) continue;
        const rot = rng.next() * Math.PI, w = rng.range(70, 160), d = rng.range(60, 140), sp = 8;
        const ca = Math.cos(rot), sa = Math.sin(rot);
        for (let i = -w / 2; i < w / 2; i += sp) for (let j = -d / 2; j < d / 2; j += sp) {
          const x = cx + i * ca - j * sa, z = cz + i * sa + j * ca;
          if (excluded(x, z) || t.slopeAt(x, z) > 0.35) continue;
          add('oliveira', x + rng.range(-0.6, 0.6), z + rng.range(-0.6, 0.6), rng.range(0.8, 1.15), rng.next() * 6);
        }
      }
    }

    // 3) Uma malha por espécie e quadrícula, com instâncias finas.
    for (const [key, arr] of buckets) {
      const sp = key.split(':')[0] as Species;
      const base = bases.get(sp)!;
      const mats = new Float32Array(arr), cols = new Float32Array(colorBuckets.get(key)!);
      const make = (src: Mesh, name: string) => {
        const m = src.clone(name)!;
        // Geometria própria por quadrícula: partilhada, o WebGL reutilizava os buffers
        // de instâncias da primeira quadrícula e as restantes árvores não apareciam.
        m.makeGeometryUnique();
        m.setEnabled(true);
        m.isPickable = false;
        m.thinInstanceSetBuffer('matrix', mats, 16, true);
        m.thinInstanceSetBuffer('color', cols, 4, true);
        m.thinInstanceRefreshBoundingInfo(false);
        this.chunks.push(m);
        return m;
      };
      this.pairs.push({ near: make(base, `veg_${key}`), far: make(lites.get(sp)!, `vegl_${key}`) });
    }
    void nx; void nz;
  }

  /** Esconde quadrículas longe da câmara (o nevoeiro disfarça o corte). */
  cull(cam: Vector3, maxDist: number) {
    // Perto: modelo completo; longe: modelo leve; muito longe: nada (o nevoeiro disfarça).
    const md2 = maxDist * maxDist, nd = this.opt.nearDist;
    for (const { near, far } of this.pairs) {
      const c = near.getBoundingInfo().boundingSphere;
      const d = Math.max(0, Math.hypot(c.centerWorld.x - cam.x, c.centerWorld.z - cam.z) - c.radiusWorld);
      const vis = d * d < md2;
      const isNear = vis && d < nd;
      near.isVisible = isNear;
      far.isVisible = vis && !isNear;
    }
  }

}
export type { RGB };
