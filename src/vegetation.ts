import { Mesh, Matrix, Quaternion, Vector3, Scene } from '@babylonjs/core';
import { Builder, v, RGB } from './builder';
import { Terrain, smoothstep } from './terrain';
import { fbm, Rng } from './noise';

/** Espécies da Raia em S. Mamede. Modelos de poucos polígonos, desenhados por instâncias. */
type Species = 'sobreiro' | 'azinheira' | 'oliveira' | 'castanheiro' | 'esteva' | 'rocha';

function model(sp: Species, scene: Scene): Mesh {
  const b = new Builder();
  switch (sp) {
    case 'sobreiro': {
      // Tronco descortiçado cor de tijolo em baixo, cortiça cinzenta em cima; copa larga e baixa.
      b.cylinder(v(0, 1.0, 0), 0.7, 2.0, [0.62, 0.28, 0.16], 6, 0.85);
      b.cylinder(v(0.25, 2.6, 0), 0.5, 1.6, [0.42, 0.38, 0.33], 6, 0.6, 0);
      b.blob(v(0.4, 4.4, 0.2), v(6.5, 3.0, 6.0), [0.27, 0.36, 0.18]);
      b.blob(v(-1.2, 4.0, -0.8), v(4.2, 2.4, 4.0), [0.24, 0.33, 0.16]);
      break;
    }
    case 'azinheira': {
      b.cylinder(v(0, 1.1, 0), 0.6, 2.2, [0.38, 0.35, 0.31], 6, 0.7);
      b.blob(v(0, 4.0, 0), v(5.5, 3.6, 5.5), [0.25, 0.3, 0.2]);
      b.blob(v(1.0, 3.4, 0.8), v(3.2, 2.4, 3.2), [0.28, 0.32, 0.22]);
      break;
    }
    case 'oliveira': {
      b.cylinder(v(0, 0.7, 0), 0.55, 1.4, [0.4, 0.36, 0.3], 5, 0.8);
      b.blob(v(0, 2.4, 0), v(3.6, 2.4, 3.4), [0.5, 0.56, 0.4], 0.2);
      break;
    }
    case 'castanheiro': {
      b.cylinder(v(0, 2.2, 0), 0.8, 4.4, [0.34, 0.25, 0.18], 6, 0.6);
      b.blob(v(0, 7.5, 0), v(7.0, 6.5, 7.0), [0.3, 0.42, 0.17]);
      b.blob(v(0.8, 10.0, 0.3), v(4.5, 4.0, 4.5), [0.33, 0.45, 0.19]);
      break;
    }
    case 'esteva': {
      b.blob(v(0, 0.6, 0), v(2.2, 1.3, 2.0), [0.22, 0.29, 0.17], 0.25);
      break;
    }
    case 'rocha': {
      b.blob(v(0, 0.4, 0), v(3.5, 2.2, 2.6), [0.56, 0.54, 0.5], 0.2, 0);
      b.blob(v(1.4, 0.3, 0.6), v(2.0, 1.6, 1.8), [0.5, 0.49, 0.46], 0.2, 0);
      break;
    }
  }
  const m = b.build(`m_${sp}`, scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

export interface Exclusion { x: number; z: number; r: number; }

export interface VegetationOptions {
  density: number;       // 1 = alta, 0.5 = telemóvel fraco
  chunkSize: number;     // metros
  exclusions: Exclusion[];
  villages: { x: number; z: number }[]; // onde há olival à volta
}

/**
 * Coloca a vegetação por manchas realistas e agrupa-a em quadrículas,
 * para que o motor só desenhe as que estão à vista.
 */
export class Vegetation {
  chunks: Mesh[] = [];
  count = 0;

  constructor(private scene: Scene, private terrain: Terrain, private opt: VegetationOptions) {}

  build() {
    const t = this.terrain, o = this.opt;
    const species: Species[] = ['sobreiro', 'azinheira', 'oliveira', 'castanheiro', 'esteva', 'rocha'];
    const bases = new Map<Species, Mesh>(species.map(s => [s, model(s, this.scene)]));
    const cs = o.chunkSize;
    const nx = Math.ceil(t.meta.widthM / cs), nz = Math.ceil(t.meta.depthM / cs);
    const buckets = new Map<string, number[]>();
    const add = (sp: Species, x: number, z: number, scale: number, rot: number) => {
      const cx = Math.floor((x - t.xMin) / cs), cz = Math.floor((z - t.zMin) / cs);
      const key = `${sp}:${cx}:${cz}`;
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      const y = t.heightAt(x, z) - 0.3;
      const S = scale * 1.6; // árvores um pouco exageradas para se lerem bem, como nos jogos do género
      const m = Matrix.Compose(new Vector3(S, S, S), Quaternion.RotationAxis(Vector3.Up(), rot), new Vector3(x, y, z));
      arr.push(...m.asArray());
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
      const m = base.clone(`veg_${key}`)!;
      // Geometria própria por quadrícula: partilhada, o WebGL reutilizava os buffers
      // de instâncias da primeira quadrícula e as restantes árvores não apareciam.
      m.makeGeometryUnique();
      m.setEnabled(true);
      m.isPickable = false;
      m.thinInstanceSetBuffer('matrix', new Float32Array(arr), 16, false);
      m.thinInstanceRefreshBoundingInfo(false);
      m.alwaysSelectAsActiveMesh = false;
      this.chunks.push(m);
    }
    void nx; void nz;
  }

  /** Esconde quadrículas longe da câmara (o nevoeiro disfarça o corte). */
  cull(cam: Vector3, maxDist: number) {
    const md2 = maxDist * maxDist;
    for (const m of this.chunks) {
      const c = m.getBoundingInfo().boundingSphere.centerWorld;
      const d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2;
      m.isVisible = d2 < md2;
    }
  }
}
export type { RGB };
