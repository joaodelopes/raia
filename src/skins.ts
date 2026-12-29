import { RawTexture, Scene, StandardMaterial, Texture, Vector3, type AbstractMesh, type Mesh } from '@babylonjs/core';

/** A roupa de um modelo: as imagens de cor e de relevo, e em que pé está o descarregamento. */
interface Skin { name: string; mat: StandardMaterial; color: string; relief?: string; draft?: string; drafted?: Promise<void>; small?: Texture; sharp: number; done: boolean; wait?: Promise<void>; tries: number }

/** Afinação, em ms: a pausa entre imagens que ninguém pediu, e a espera depois de uma falha (mais comprida a cada uma, até `tries` vezes). */
const PACE = { rest: 150, retry: 6000, tries: 5 };

/** Está mesmo a ser desenhada? (Uma malha de instâncias sem nenhuma não conta.) */
const shown = (m: AbstractMesh) => m.isEnabled() && (!m.isVerticesDataPresent('world0') || (m as Mesh).thinInstanceCount > 0);

/**
 * As imagens dos modelos não vêm todas antes de o jogo abrir. Cada modelo começa com uma cor lisa e pede as suas
 * quando aparece no mapa, ou antes, se já se sabe que vai fazer falta (`need`). As outras chegam uma a uma enquanto
 * se joga (`later`). Os materiais têm sempre cor e relevo, lisos ou não, para não se refazerem a meio do jogo.
 * Em qualidade alta o jogo abre com a versão pequena da cor (`draft`), dez vezes mais leve, e as imagens inteiras
 * trocam-se por ela logo a seguir, já com a vila à vista.
 */
export class Skins {
  private all: Skin[] = [];
  private queue: Skin[] = []; private busy = false;
  /** O jogo já abriu: a partir daqui vêm as imagens inteiras. */
  private opened = false;
  private flat = new Map<Scene, { color: RawTexture; relief: RawTexture }>();

  /** Regista um modelo com o seu material, ainda por vestir. */
  add(mat: StandardMaterial, name: string, color: string, relief?: string, sharp = 4, draft?: string) {
    const scene = mat.getScene(), one = (a: number[]) => RawTexture.CreateRGBATexture(new Uint8Array(a), 1, 1, scene, false, false);
    let flat = this.flat.get(scene);
    if (!flat) this.flat.set(scene, flat = { color: one([186, 168, 146, 128]), relief: one([128, 128, 255, 255]) });
    mat.diffuseTexture = flat.color;
    if (relief) mat.bumpTexture = flat.relief;
    const skin: Skin = { name, mat, color, relief, draft, sharp, done: false, tries: 0 };
    this.all.push(skin);
    const seen = mat.onBindObservable.add(m => { if (skin.done) mat.onBindObservable.remove(seen); else if (!skin.wait && shown(m)) void (this.opened ? this.load(skin) : this.sketch(skin)); });
  }

  /** Quantos modelos já têm as imagens, e quantos há. */
  get count() { return { done: this.all.filter(s => s.done).length, all: this.all.length }; }
  /** Os nomes dos que ainda não têm (ou dos que já têm). */
  names(done = false) { return this.all.filter(s => s.done === done).map(s => s.name); }

  /** Pede já as imagens destes modelos (antes de o jogo abrir, as pequenas). */
  need(names: Iterable<string>) { const list = new Set(names), those = this.all.filter(s => list.has(s.name)); return this.opened ? this.fetch(those) : Promise.all(those.map(s => this.sketch(s))).then(() => {}); }
  /** Pede já as deste material. */
  wear(mat: StandardMaterial) { return this.fetch(this.all.filter(s => s.mat === mat)); }
  /**
   * Abre o jogo: pede as de tudo o que está agora no mapa até `reach` metros de um ponto, à vista da câmara ou não, e
   * acaba quando já se pode mostrar. As inteiras, e o que está mais longe, vêm a seguir.
   */
  async around(scene: Scene, at: Vector3, reach: number) {
    const near = new Set<unknown>(), far = new Set<unknown>();
    for (const m of scene.meshes) if (m.material && shown(m)) {
      const b = m.getBoundingInfo().boundingSphere;
      (m.alwaysSelectAsActiveMesh || Vector3.Distance(b.centerWorld, at) - b.radiusWorld < reach ? near : far).add(m.material);
    }
    const now = this.all.filter(s => near.has(s.mat));
    await Promise.all(now.map(s => this.sketch(s)));
    this.opened = true;
    this.later([...now, ...this.all.filter(s => far.has(s.mat))].map(s => s.name));
  }
  /** Manda vir estas a seguir, uma de cada vez, sem pressa. As que não têm modelo não contam. */
  later(names: Iterable<string>) {
    for (const n of names) for (const s of this.all) if (s.name === n && !s.done && !s.wait && !this.queue.includes(s)) this.queue.push(s);
    void this.run();
  }

  private async run() {
    if (this.busy) return;
    this.busy = true;
    for (let s = this.queue.shift(); s; s = this.queue.shift()) {
      if (s.done || s.wait) continue;
      await this.load(s);
      await pause(PACE.rest);
    }
    this.busy = false;
  }
  /** Veste a versão pequena; quem não a tem recebe logo a inteira. */
  private sketch(s: Skin): Promise<void> {
    if (!s.draft || s.wait) return this.load(s);
    return (s.drafted ??= image(s.draft, s.mat.getScene()).then(small => {
      if (s.done) { small.dispose(); return; }
      small.anisotropicFilteringLevel = s.sharp;
      s.mat.diffuseTexture = s.small = small;
    }).catch(() => this.load(s)));
  }
  private async fetch(list: Skin[]) { await Promise.all(list.map(s => this.load(s))); }
  /** Descarrega e veste. Se a rede falhar, o modelo fica liso e tenta-se outra vez daí a pouco. */
  private load(s: Skin): Promise<void> {
    if (s.done) return Promise.resolve();
    return (s.wait ??= Promise.all([image(s.color, s.mat.getScene()), s.relief ? image(s.relief, s.mat.getScene()) : undefined]).then(([color, relief]) => {
      color.anisotropicFilteringLevel = s.sharp;
      s.mat.diffuseTexture = color;
      if (s.small) { const old = s.small; s.small = undefined; setTimeout(() => old.dispose(), 3000); } // (os materiais ardidos ainda a podem estar a usar: syncChar)
      if (relief) s.mat.bumpTexture = relief;
      s.done = true;
    }).catch(e => {
      console.warn('imagem', s.name, e);
      s.tries = Math.min(PACE.tries, s.tries + 1);
      setTimeout(() => { s.wait = undefined; void this.load(s); }, PACE.retry * s.tries);
    }));
  }
}

const pause = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const image = (url: string, scene: Scene) => new Promise<Texture>((ok, no) => {
  const t: Texture = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, () => ok(t), message => { t.dispose(); no(new Error(message || url)); });
});

/** As imagens de todos os modelos do jogo. */
export const skins = new Skins();
