import { Color3, Material, Matrix, Mesh, MeshBuilder, Quaternion, StandardMaterial, Vector3, type Scene } from '@babylonjs/core';
import type { RtsCamera } from '../camera';
import { t, tk } from '../i18n';
import { CORPS, type Mix } from '../sim/corps';
import type { Game, Vec2 } from '../sim/game';
import type { OrderError } from '../sim/war';
import { button, el, icon } from './dom';
import type { Hud } from './hud';
import { CORPS_ICON, UI } from './icons';
import { BUILDINGS } from '../sim/data';
import type { Man } from './troops';
import type { GameView } from './view';

/** Só com rato: num ecrã de toque não há botão direito nem maneira de desenhar uma caixa sem mexer o mapa. */
export const canCommand = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const MOST = 128;
/** Distância (em pixéis) a que um clique ainda acerta num homem, e metros a que o botão direito acerta neles. */
const CLICK = 22, FOE = 16;

interface World {
  scene: Scene; canvas: HTMLCanvasElement; game: Game; view: GameView; rig: RtsCamera; hud: Hud;
  pickGround(): Vec2 | null; busy(): boolean; sound(what: 'grito' | 'pousar', at: Vec2): void; save(): void;
}

/**
 * Mandar em cada soldado, só no computador: escolhem-se com uma caixa (tecla C, ou Shift e arrastar) ou com um clique,
 * e o botão direito manda-os para o chão, atacar uma incursão ou de volta à vila.
 */
export class Command {
  /** O botão ao lado da tropa, e a barra com quem está escolhido. */
  readonly button = button('icon pick', '', () => this.toggle(), UI.pick, t('pickMode'));
  readonly bar = el('div', 'place pickbar glass hidden');
  private on = false; private from: { x: number; y: number; more: boolean } | null = null;
  private box = el('div', 'pickbox hidden'); private rings: Mesh; private mark: Mesh; private buf = new Float32Array(16 * MOST);
  private key = ''; private pulse = 9; private at: Vec2 = { x: 0, z: 0 };

  constructor(private w: World) {
    const { scene, canvas } = w, make = (name: string, color: Color3, inner: number) => {
      const m = MeshBuilder.CreateTorus(name, { diameter: 2 - inner, thickness: inner, tessellation: 24 }, scene), mat = new StandardMaterial(name, scene);
      mat.disableLighting = true; mat.emissiveColor = color; mat.fogEnabled = false; mat.zOffset = -6; mat.transparencyMode = Material.MATERIAL_OPAQUE;
      m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
      return m;
    };
    this.rings = make('escolhidos', new Color3(0.45, 1, 0.55), 0.2); this.rings.thinInstanceSetBuffer('matrix', this.buf, 16, false); this.rings.thinInstanceCount = 0; this.rings.setEnabled(false);
    this.mark = make('destino', new Color3(0.45, 1, 0.55), 0.24); this.mark.setEnabled(false);
    document.body.append(this.box);
    if (!canCommand()) return;
    canvas.addEventListener('pointerdown', e => this.down(e));
    window.addEventListener('pointermove', e => this.move(e));
    window.addEventListener('pointerup', e => this.up(e));
  }

  /** Quem está escolhido agora, e com quem anda (0 = a guarnição). */
  get picked() { return this.w.view.troops.pickable.filter(p => p.m.picked); }
  get active() { return this.on || !!this.key; }

  toggle(on = !this.on) {
    if (!canCommand() || (on && this.w.busy())) return;
    this.on = on; this.w.rig.drawing = on; this.w.rig.setCursor(on ? 'crosshair' : 'grab');
    if (on) { this.w.hud.select(null); this.w.hud.closeTroops(); }
    this.paint();
  }
  /** Larga toda a gente. Devolve se havia alguma coisa para largar. */
  drop() {
    const had = this.on || this.picked.length > 0;
    for (const p of this.picked) p.m.picked = false;
    if (this.on) this.toggle(false);
    this.cancel(); this.paint();
    return had;
  }
  private cancel() { this.from = null; this.box.classList.add('hidden'); this.w.rig.drawing = this.on; }

  // ---------- Rato ----------

  private spot(e: MouseEvent) { const r = this.w.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private down(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || this.w.busy() || !(this.on || e.shiftKey)) return;
    this.from = { ...this.spot(e), more: e.shiftKey }; this.w.rig.drawing = true;
  }
  private move(e: PointerEvent) {
    if (!this.from) return;
    const p = this.spot(e), { from } = this, s = this.box.style, r = this.w.canvas.getBoundingClientRect();
    s.left = `${r.left + Math.min(p.x, from.x)}px`; s.top = `${r.top + Math.min(p.y, from.y)}px`; s.width = `${Math.abs(p.x - from.x)}px`; s.height = `${Math.abs(p.y - from.y)}px`;
    this.box.classList.toggle('hidden', Math.hypot(p.x - from.x, p.y - from.y) < 5);
  }
  private up(e: PointerEvent) {
    const { from } = this;
    if (e.pointerType !== 'mouse') return;
    if (from && e.button === 0) {
      const p = this.spot(e), wide = Math.hypot(p.x - from.x, p.y - from.y) >= 5;
      this.cancel();
      if (wide) this.take(q => q.x >= Math.min(p.x, from.x) && q.x <= Math.max(p.x, from.x) && q.y >= Math.min(p.y, from.y) && q.y <= Math.max(p.y, from.y), from.more && this.picked.length > 0);
      else this.hit(p, from.more);
      this.paint();
    } else if (e.button === 2 && e.target === this.w.canvas && !this.w.rig.dragged && !this.w.busy() && this.picked.length) this.send();
  }
  /** Onde está cada um no ecrã. */
  private screen() {
    const { scene, view, canvas } = this.w, eng = scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), k = canvas.clientWidth / W, vp = scene.activeCamera!.viewport.toGlobal(W, H), out = new Vector3();
    return view.troops.pickable.map(p => {
      Vector3.ProjectToRef(new Vector3(p.m.x, view.troops.height(p.m) + 1.6, p.m.z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp, out);
      return { ...p, x: out.x * k, y: out.y * k, seen: out.z > 0 && out.z < 1 };
    });
  }
  private take(inside: (q: { x: number; y: number }) => boolean, more: boolean) {
    const all = this.screen();
    for (const q of all) q.m.picked = (more && q.m.picked) || (q.seen && inside(q));
    if (!all.some(q => q.m.picked)) this.w.hud.toast(t('pickNone'));
  }
  /** Um clique: o homem mais perto do rato, se houver algum (com Shift, junta-se aos outros ou sai deles). */
  private hit(p: { x: number; y: number }, more: boolean) {
    const best = this.screen().filter(q => q.seen).map(q => [Math.hypot(q.x - p.x, q.y - p.y), q.m] as const).sort((a, b) => a[0] - b[0])[0], m = best && best[0] < CLICK ? best[1] : null;
    if (!more) for (const q of this.picked) if (q.m !== m) q.m.picked = false;
    if (m) m.picked = more ? !m.picked : true;
    return !!m;
  }
  /** Um clique normal no mapa (sem o modo ligado): escolhe um soldado, se foi em cima dele. */
  click(e: MouseEvent) { if (!canCommand() || this.on) return this.on; const had = this.picked.length > 0, m = this.hit(this.spot(e), e.shiftKey); if (had || m) this.paint(); return m; }

  // ---------- Ordens ----------

  /** Botão direito: em cima deles é atacar, na Câmara ou no quartel é voltar, no resto é ir para lá. */
  private send() {
    const { game: g, view, hud } = this.w, p = this.w.pickGround();
    if (!p) return;
    const foe = view.troops.foeAt(p, FOE), b = g.s.buildings.find(q => q.id === view.buildingAt(p.x, p.z));
    if (foe !== null) this.order('attack', p, foe);
    else if (b && (b.type === 'camara' || BUILDINGS[b.type].trains)) this.home();
    else this.order('hold', p);
    hud.update();
  }
  private refuse(id: number, mode: 'hold' | 'attack', at: Vec2): OrderError | null {
    const { war, bands } = this.w.game;
    if (id) return bands.orderError(id, mode, at);
    return war.fighting(0) ? 'fight' : war.besieged ? 'siege' : mode === 'hold' && war.barred(at) ? 'place' : null;
  }
  /** Os escolhidos por grupos, conforme com quem andam. */
  private groups() { const out = new Map<number, Man[]>(); for (const { m, id } of this.picked) out.set(id, [...(out.get(id) ?? []), m]); return out; }
  private order(mode: 'hold' | 'attack', at: Vec2, raid?: number) {
    const { game: g, view, hud } = this.w, went: number[] = []; let n = 0, why: OrderError | null = null;
    for (const [id, men] of this.groups()) {
      const e = this.refuse(id, mode, at);
      if (e) { why ??= e; continue; }
      const mix: Mix = { lanca: 0, besta: 0, cavalo: 0 }; for (const m of men) mix[m.kind ?? 'lanca']++;
      let to = g.bands.detach(mix, id || undefined);
      if (to === null) continue;
      if (to !== id) view.troops.assign(to, men);
      // Quem vai para o mesmo sítio e está ao pé segue junto.
      const mate = went.find(q => { const a = g.bands.of(q), b = g.bands.of(to!); return a && b && !b.who && Math.hypot(a.x - b.x, a.z - b.z) < 25; });
      if (mate !== undefined) { g.bands.merge(to, mate); view.troops.assign(mate, [...view.troops.menOf(mate), ...men]); to = mate; }
      const f = g.bands.order(to, mode, at, raid);
      if (f) { why ??= f; continue; }
      went.push(to); n += men.length;
    }
    if (n) {
      hud.toast(t(mode === 'hold' ? 'ev_pickGo' : 'ev_pickHit', { n }), mode === 'hold' ? 'good' : 'gold');
      this.w.sound(mode === 'hold' ? 'pousar' : 'grito', at); this.pulse = 0; this.at = at;
      (this.mark.material as StandardMaterial).emissiveColor = mode === 'hold' ? new Color3(0.45, 1, 0.55) : new Color3(1, 0.3, 0.2);
      this.w.save();
    } else if (why) hud.toast(tk('oe_' + why), 'bad');
  }
  /** De volta à vila. */
  home() {
    const { game: g, view, hud } = this.w; let n = 0;
    for (const [id, men] of this.groups()) {
      if (!id) continue; // já lá estão
      const mix: Mix = { lanca: 0, besta: 0, cavalo: 0 }; for (const m of men) mix[m.kind ?? 'lanca']++;
      const to = g.war.fighting(id) ? id : g.bands.detach(mix, id);
      if (to === null) continue;
      if (to !== id) view.troops.assign(to, men);
      g.bands.recall(to); n += men.length;
    }
    if (n) { hud.toast(t('ev_pickBack', { n })); this.w.save(); }
    this.drop(); hud.update();
  }

  // ---------- Ecrã ----------

  private paint() {
    const list = this.picked, n = list.length, mix = CORPS.map(k => list.filter(p => (p.m.kind ?? 'lanca') === k).length), key = this.on || n ? `${this.on}${mix}` : '';
    this.button.classList.toggle('on', this.on); this.w.hud.root.classList.toggle('picking', !!key);
    if (key === this.key) return;
    this.key = key; this.bar.classList.toggle('hidden', !key);
    if (!key) return;
    const text = el('div', 'text'), kinds = el('span', 'fxs');
    text.append(el('h3', '', n ? t(n > 1 ? 'pickN' : 'pick1', { n }) : t('pickMode')), el('p', '', t(n ? 'pickHow' : 'pickHint')));
    CORPS.forEach((k, i) => { if (mix[i]) { const c = el('span', 'fx'); c.append(icon(CORPS_ICON[k]), el('b', '', String(mix[i]))); kinds.append(c); } });
    this.bar.replaceChildren(...(n ? [kinds] : []), text, ...(list.some(p => p.id) ? [button('ghost', t('pickHome'), () => this.home(), UI.back)] : []), button('icon', '', () => { this.drop(); }, UI.close, t('pickDrop')));
  }
  /** Em cada frame: as argolas aos pés dos escolhidos e a marca de para onde foram. `scale`: tamanho das figuras. */
  sync(dt: number, scale: number) {
    if (this.w.busy() && this.active) this.drop();
    const { view } = this.w, list = this.key ? this.picked.slice(0, MOST) : [], q = Quaternion.Identity();
    list.forEach(({ m }, i) => Matrix.ComposeToRef(new Vector3(0.95 * scale, 0.95 * scale, 0.95 * scale), q, new Vector3(m.x, view.troops.height(m) + 0.25, m.z), this.temp).copyToArray(this.buf, i * 16));
    this.rings.setEnabled(list.length > 0);
    if (list.length) { this.rings.thinInstanceCount = list.length; this.rings.thinInstanceBufferUpdated('matrix'); }
    if (this.key) this.paint();
    this.pulse += dt;
    const on = this.pulse < 1.1, k = this.pulse / 1.1;
    this.mark.setEnabled(on);
    if (on) { this.mark.position.set(this.at.x, view.ground(this.at.x, this.at.z) + 0.6, this.at.z); this.mark.scaling.setAll(scale * (6 - 4.2 * k)); }
  }
  private temp = new Matrix();
}
