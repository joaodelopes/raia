import type { Scene } from '@babylonjs/core';
import { Matrix, Vector3 } from '@babylonjs/core';
import type { RtsCamera } from '../camera';
import type { Terrain } from '../terrain';
import type { BuildingType } from '../sim/data';
import type { Game, Vec2 } from '../sim/game';
import { cellOf, CELL } from '../sim/grid';
import { place, t, tk } from '../i18n';
import { heads } from '../sim/bands';
import { goods } from './alarm';
import { bandName } from './captains';
import { SIDE_COLOR } from './frontier';
import { UI } from './icons';
import { GREENS, Relief } from './relief';

/** O que há no mapa além da vila: o que não muda durante o jogo. */
export interface MiniWorld {
  terrain: Terrain; game: Game; rig: RtsCamera;
  /** Rios e estradas reais. */
  rivers: Vec2[][]; roads: Vec2[][];
  /** Vilas vizinhas já feitas. */
  towns: (Vec2 & { r: number; name: string })[];
  /** Na sala: as vilas dos outros (`mine`: a cor do jogador). */
  rivals?: () => (Vec2 & { color: string; name: string })[]; mine?: string;
  /** Carregou num sítio do mapa: `close` quando foi em cima de uma marca. */
  go(at: Vec2, close: boolean): void;
  /** Minimizar, ou voltar a abrir. */
  fold(): void;
}
/** Uma marca com nome, para a legenda e para se carregar nela. */
interface Mark extends Vec2 { name: string }

const KIND: Partial<Record<BuildingType, string>> = {
  camara: '#ffc145', casa: '#e8623c', igreja: '#ffffff', misericordia: '#ffffff', quinta: '#f2d23c', moinho: '#f2d23c', padaria: '#f2d23c', queijaria: '#f2d23c', fumeiro: '#f2d23c', adega: '#f2d23c', fonte: '#ffffff', pelourinho: '#ffffff', cruzeiro: '#ffffff', jardim: '#8fc23a', mercado: '#b56be0', lagar: '#8fc23a', corticeiro: '#b0733c',
  quartel: '#3f7fe8', tiro: '#3f7fe8', cavalos: '#3f7fe8', torre: '#3f7fe8', armeiro: '#3f7fe8', polvorista: '#3f7fe8', fundicao: '#3f7fe8', baluarte: '#3f7fe8', castelo: '#ffc145'
};
const OURS = '#2f7de1', THEIRS = '#e5282a', FPS = 9;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '') => { const e = document.createElement(tag); e.className = cls; return e; };

/**
 * O mapa pequeno ao canto, com o norte ao alto: a vila, a terra que é nossa, as atalaias e quem vem a caminho. Carregar
 * (ou arrastar) leva a câmara para lá; o botão troca entre a vila e a raia toda.
 */
export class Minimap {
  readonly root = el('div', 'mini glass');
  private canvas = el('canvas'); private g = this.canvas.getContext('2d')!;
  private tip = el('span', 'name'); private zoom = el('button', 'icon'); private fold = el('button', 'icon fold'); private open = el('button', 'open');
  /** Tudo o que não mexe (relevo, terra, ruas, edifícios), já à escala; só se refaz quando muda. */
  private still = document.createElement('canvas'); private stillKey = '';
  private land = document.createElement('canvas');
  private relief: Relief;
  private far = false; private view = { x: 0, z: 0, half: 500 };
  private wait = 0; private time = 0; private marks: Mark[] = []; private hover: { x: number; y: number } | null = null;
  private corner = new Vector3(); private still0 = Matrix.Identity();

  constructor(private scene: Scene, private w: MiniWorld) {
    const T = w.terrain;
    this.relief = new Relief(T, T.xMin, T.xMax, T.zMin, T.zMax, Math.round((T.xMax - T.xMin) / 10), GREENS, 34);
    this.zoom.innerHTML = `<i class="ic">${UI.expand}</i>`;
    this.zoom.onclick = () => { this.far = !this.far; this.label(); this.wait = 0; };
    this.fold.innerHTML = `<i class="ic">${UI.minus}</i>`; this.open.innerHTML = `<i class="ic">${UI.map}</i><span></span>`;
    this.fold.onclick = this.open.onclick = () => w.fold();
    this.root.append(this.canvas, this.tip, this.fold, this.zoom, this.open);
    this.label();
    const at = (e: PointerEvent) => { const r = this.canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * this.canvas.width, y: ((e.clientY - r.top) / r.height) * this.canvas.height }; };
    let held = false, moved = false;
    this.canvas.addEventListener('pointerdown', e => { if (e.button) return; held = true; moved = false; this.canvas.setPointerCapture(e.pointerId); this.pick(at(e), false); });
    this.canvas.addEventListener('pointermove', e => {
      const p = at(e);
      this.hover = e.pointerType === 'mouse' ? p : null;
      if (held && (moved ||= Math.hypot(e.movementX, e.movementY) > 1)) this.pick(p, true); else this.wait = Math.min(this.wait, 0.02);
    });
    this.canvas.addEventListener('pointerup', () => { held = false; });
    this.canvas.addEventListener('pointercancel', () => { held = false; });
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('wheel', e => { e.preventDefault(); const far = e.deltaY > 0; if (far !== this.far) this.zoom.click(); }, { passive: false });
  }

  /** Aberto ou minimizado: em ecrãs grandes fica uma etiqueta no sítio dele; nos pequenos desaparece. */
  show(on: boolean) { this.root.classList.toggle('shut', !on); this.wait = 0; }
  /** A legenda do botão (e quando muda a língua). */
  label() {
    const name = (b: HTMLElement, s: string) => { b.title = s; b.setAttribute('aria-label', s); };
    name(this.zoom, t(this.far ? 'miniNear' : 'miniFar')); name(this.fold, t('miniFold')); name(this.open, t('mini'));
    this.zoom.classList.toggle('on', this.far); this.open.lastElementChild!.textContent = t('miniOpen');
  }

  private px(x: number) { return ((x - this.view.x + this.view.half) / (2 * this.view.half)) * this.canvas.width; }
  private py(z: number) { return ((this.view.z + this.view.half - z) / (2 * this.view.half)) * this.canvas.width; }

  private near(p: { x: number; y: number }, reach: number): Mark | undefined {
    let best: Mark | undefined, d = reach;
    for (const m of this.marks) { const q = this.edge(m), k = Math.hypot(q.x - p.x, q.y - p.y); if (k < d) { d = k; best = m; } }
    return best;
  }
  private pick(p: { x: number; y: number }, drag: boolean) {
    const m = drag ? undefined : this.near(p, 9 * this.dpr), k = (2 * this.view.half) / this.canvas.width;
    this.w.go(m ?? { x: this.view.x - this.view.half + p.x * k, z: this.view.z + this.view.half - p.y * k }, !!m);
  }
  private get dpr() { return this.canvas.width / Math.max(1, this.canvas.clientWidth); }

  /** O que cabe no mapa: a vila, que vai crescendo, ou tudo o que interessa na raia. */
  private frame() {
    const { game: g, towns, rivals } = this.w, h = g.hall, v = this.view;
    if (!this.far) {
      const r = g.s.buildings.reduce((m, b) => Math.max(m, Math.abs(b.x - h.x), Math.abs(b.z - h.z)), 0);
      v.x = h.x; v.z = h.z; v.half = Math.min(900, Math.max(480, Math.ceil((r * 1.35) / 60) * 60));
      return;
    }
    const at: Vec2[] = [h, ...towns, ...(g.castile ? [...g.castile.sites.posts, ...g.castile.sites.villages] : []), ...(rivals?.() ?? [])];
    const X = at.map(p => p.x), Z = at.map(p => p.z), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z);
    v.x = (x0 + x1) / 2; v.z = (z0 + z1) / 2; v.half = Math.max(x1 - x0, z1 - z0) / 2 + 700;
  }

  /** Em cada frame; o mapa só se redesenha umas nove vezes por segundo. */
  sync(dt: number) {
    if (!this.relief.done) this.relief.paint(Math.max(2.5, dt * 80)); // (num aparelho lento, mais de cada vez)
    this.time += dt;
    if ((this.wait -= dt) > 0 || !this.canvas.clientWidth) return;
    this.wait = 1 / FPS;
    const size = Math.round(this.canvas.clientWidth * Math.min(2, devicePixelRatio || 1));
    if (!size) return;
    if (this.canvas.width !== size) { this.canvas.width = this.canvas.height = size; this.stillKey = ''; }
    this.frame();
    const { game: g } = this.w, v = this.view, posts = g.castile?.s.posts.map(p => p.side + (p.up > 0 ? 1 : 0)).join() ?? '';
    const key = [size, v.x, v.z, v.half, g.version, g.s.buildings.filter(b => b.built >= 1).length, g.walls.built.size, posts, this.relief.done || Math.floor(this.time * 3), this.w.rivals?.().length].join();
    if (key !== this.stillKey) { this.stillKey = key; this.paintStill(size); }
    this.paintLive();
  }

  // ---------- O que não mexe ----------

  private line(g: CanvasRenderingContext2D, pts: Vec2[], color: string, w: number) {
    g.strokeStyle = color; g.lineWidth = w; g.lineJoin = g.lineCap = 'round';
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(this.px(p.x), this.py(p.z)) : g.moveTo(this.px(p.x), this.py(p.z)))); g.stroke();
  }
  private paintStill(S: number) {
    const c = this.still, w = this.w, G = w.game, v = this.view, k = S / (2 * v.half), u = this.dpr;
    c.width = c.height = S;
    const g = c.getContext('2d')!, R = this.relief;
    g.fillStyle = '#7f9a5c'; g.fillRect(0, 0, S, S);
    g.imageSmoothingQuality = 'high';
    g.drawImage(R.canvas, this.px(R.x0), this.py(R.z1), (R.x1 - R.x0) * k, (R.z1 - R.z0) * k);
    for (const l of w.rivers) this.line(g, l, '#4aa3d8', Math.max(1.6 * u, 9 * k));
    for (const l of w.roads) this.line(g, l, 'rgba(250,232,190,.85)', Math.max(1.1 * u, 6 * k));
    this.paintLand(g, S, k, u);
    for (const p of w.towns) this.town(g, p, '#f4ead6', u);
    if (G.castile) {
      const { sites } = G.castile;
      for (const p of sites.villages) this.town(g, p, SIDE_COLOR[G.castile.post(p.id)?.side ?? 'deles'] ?? THEIRS, u);
      for (const p of sites.posts) this.tower(g, p, SIDE_COLOR[G.castile.post(p.id).side], u);
    }
    for (const p of w.rivals?.() ?? []) this.town(g, p, p.color, u);
    // Ruas, muralhas e edifícios da vila.
    const q = Math.max(1, CELL * k * 0.8), dot = (n: number, color: string, s: number) => { const p = G.grid.center(...cellOf(n)); g.fillStyle = color; g.fillRect(this.px(p.x) - s / 2, this.py(p.z) - s / 2, s, s); };
    for (const n of G.streets) dot(n, '#f3dfb0', q);
    const s = Math.max(1.6 * u, CELL * k * 1.15);
    for (const n of G.walls.at) dot(n, G.walls.built.has(n) ? '#4a3f38' : 'rgba(74,63,56,.4)', s);
    for (const b of G.s.buildings) {
      if (b.type === 'baluarte' && b.cells) { for (const n of b.cells) dot(n, '#4a3f38', s); continue; }
      const big = b.type === 'camara' || b.type === 'castelo', d = Math.max((big ? 5 : 3) * u, (big ? 26 : 15) * k);
      g.globalAlpha = b.built >= 1 ? 1 : 0.55;
      g.fillStyle = 'rgba(40,26,16,.75)'; g.fillRect(this.px(b.x) - d / 2 - u * 0.6, this.py(b.z) - d / 2 - u * 0.6, d + u * 1.2, d + u * 1.2);
      g.fillStyle = b.type === 'camara' && w.mine ? w.mine : KIND[b.type] ?? '#c9a06a'; g.fillRect(this.px(b.x) - d / 2, this.py(b.z) - d / 2, d, d);
      g.globalAlpha = 1;
    }
  }
  /** A terra que é nossa: todos os círculos juntos numa só mancha, com a borda à volta. */
  private paintLand(g: CanvasRenderingContext2D, S: number, k: number, u: number) {
    const c = this.land, color = this.w.mine ?? OURS;
    const disc = (q: CanvasRenderingContext2D, less: number) => { for (const d of this.w.game.territory) { q.beginPath(); q.arc(this.px(d.x), this.py(d.z), Math.max(0, d.r * k - less), 0, 7); q.fill(); } };
    for (const [less, alpha] of [[0, 0.16], [1.5 * u, 0.95]] as const) {
      c.width = c.height = S;
      const q = c.getContext('2d')!;
      q.fillStyle = color; disc(q, 0);
      if (less) { q.globalCompositeOperation = 'destination-out'; disc(q, less); }
      g.globalAlpha = alpha; g.drawImage(c, 0, 0); g.globalAlpha = 1;
    }
  }
  private town(g: CanvasRenderingContext2D, p: Vec2, color: string, u: number) {
    const x = this.px(p.x), y = this.py(p.z), r = 4.2 * u;
    g.beginPath(); g.moveTo(x - r, y + r); g.lineTo(x - r, y - r * 0.2); g.lineTo(x, y - r * 1.2); g.lineTo(x + r, y - r * 0.2); g.lineTo(x + r, y + r); g.closePath();
    g.fillStyle = color; g.strokeStyle = 'rgba(30,20,14,.9)'; g.lineWidth = 1.2 * u; g.fill(); g.stroke();
  }
  private tower(g: CanvasRenderingContext2D, p: Vec2, color: string, u: number) {
    const x = this.px(p.x), y = this.py(p.z), r = 3.4 * u;
    g.beginPath(); g.moveTo(x, y - r * 1.35); g.lineTo(x + r, y); g.lineTo(x, y + r * 1.35); g.lineTo(x - r, y); g.closePath();
    g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.1 * u; g.fill(); g.stroke();
  }

  // ---------- O que mexe ----------

  /** O que está fora do mapa pequeno encosta-se à borda. */
  private edge(p: Vec2) {
    const S = this.canvas.width, m = 7 * this.dpr, x = this.px(p.x) - S / 2, y = this.py(p.z) - S / 2, k = Math.min(1, (S / 2 - m) / Math.max(1, Math.abs(x), Math.abs(y)));
    return { x: S / 2 + x * k, y: S / 2 + y * k, out: k < 1, a: Math.atan2(y, x) };
  }
  private dot(p: Vec2, color: string, r: number, n?: number) {
    const { g } = this, u = this.dpr, q = this.edge(p);
    if (q.out) { // uma seta a apontar para onde está
      g.save(); g.translate(q.x, q.y); g.rotate(q.a);
      g.beginPath(); g.moveTo(7 * u, 0); g.lineTo(-3 * u, -5.5 * u); g.lineTo(-3 * u, 5.5 * u); g.closePath();
      g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.4 * u; g.fill(); g.stroke(); g.restore();
      return;
    }
    g.beginPath(); g.arc(q.x, q.y, r * u, 0, 7); g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.4 * u; g.fill(); g.stroke();
    if (n) { g.fillStyle = '#fff'; g.font = `700 ${7.5 * u}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), q.x, q.y + 0.4 * u); }
  }
  private ring(p: Vec2, color: string, r = 6) {
    const { g } = this, u = this.dpr, q = this.edge(p), k = (this.time * 1.1) % 1;
    g.beginPath(); g.arc(q.x, q.y, (r + 10 * k) * u, 0, 7); g.strokeStyle = color; g.globalAlpha = 1 - k; g.lineWidth = 2 * u; g.stroke(); g.globalAlpha = 1;
  }
  private dashed(pts: Vec2[], color: string) { const u = this.dpr; this.g.setLineDash([3 * u, 3.2 * u]); this.g.lineDashOffset = -this.time * 8 * u; this.line(this.g, pts, color, 1.6 * u); this.g.setLineDash([]); }

  private paintLive() {
    const { g } = this, { game: G, towns, rivals } = this.w, s = G.s, C = G.castile, S = this.canvas.width, u = this.dpr;
    g.drawImage(this.still, 0, 0);
    this.camera();
    this.marks = [{ ...this.at(G.hall), name: tk('b_camara') }, ...towns, ...(rivals?.() ?? [])];
    if (C) this.marks.push(...C.sites.posts.map(p => ({ x: p.x, z: p.z, name: `${place(p.id)} (${tk('side_' + C.post(p.id).side).toLowerCase()})` })), ...C.sites.villages.map(p => ({ x: p.x, z: p.z, name: p.name })));
    for (const b of C?.s.bands ?? []) {
      if (b.fight) this.ring(C!.site(b.post), THEIRS);
      this.dot(b, b.ours ? OURS : THEIRS, 3.4);
      this.marks.push({ ...this.at(b), name: t(b.ours ? 'miniOurs' : 'miniTheirs', { n: b.men }) });
    }
    if (s.orders?.mode === 'hold') { const q = this.edge(s.orders); g.fillStyle = OURS; g.strokeStyle = '#fff'; g.lineWidth = u; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x, q.y - 10 * u); g.lineTo(q.x + 7 * u, q.y - 7 * u); g.lineTo(q.x, q.y - 4.5 * u); g.stroke(); g.fill(); }
    if (s.army && s.soldiers) { this.dot(s.army, OURS, 4.2); this.marks.push({ ...this.at(s.army), name: t('miniOurs', { n: s.soldiers }) }); }
    for (const b of G.bands.away) { this.dot(b, OURS, 3.6); this.marks.push({ ...this.at(b), name: `${bandName(b, G.era)}: ${heads(b.men)}` }); if (b.orders?.mode === 'hold') this.dashed([b, b.orders], OURS); }
    for (const r of s.raids) {
      if (r.path?.length && !r.fight) this.dashed([r, ...r.path], r.booty ? '#ffc145' : THEIRS);
      const R = r.siege?.relief;
      if (R) { this.dot(R, '#ffc145', 4.2); this.marks.push({ ...this.at(R), name: t('miniRelief', { n: R.men }) }); }
      this.ring(r, THEIRS);
      this.dot(r, THEIRS, 6, r.strength);
      this.marks.push({ ...this.at(r), name: r.booty ? t('hotThief', { x: goods(r.booty) }) : r.from ? `${t('hotTheirs')}: ${r.strength}` : t('miniTheirs', { n: r.strength }) });
    }
    const m = this.hover && this.near(this.hover, 9 * u);
    this.tip.textContent = m?.name ?? ''; this.canvas.style.cursor = m ? 'pointer' : 'crosshair';
    if (m) { const q = this.edge(m); g.beginPath(); g.arc(q.x, q.y, 8 * u, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.6 * u; g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `800 ${9 * u}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 3 * u; g.fillText('N', S / 2, 3 * u); g.shadowBlur = 0;
  }
  private at = (p: Vec2) => ({ x: p.x, z: p.z });

  /** O pedaço do mapa que se está a ver. */
  private camera() {
    const { g } = this, cam = this.w.rig.cam, eng = this.scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), y = cam.target.y, reach = cam.radius * 3;
    const pts = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b]) => {
      const r = this.scene.createPickingRay(a * W * eng.getHardwareScalingLevel(), b * H * eng.getHardwareScalingLevel(), this.still0, cam), k = r.direction.y < -0.01 ? (y - r.origin.y) / r.direction.y : Infinity;
      this.corner.copyFrom(r.direction).scaleInPlace(Math.min(k, reach / Math.max(0.1, Math.hypot(r.direction.x, r.direction.z)))).addInPlace(r.origin);
      return { x: this.corner.x, z: this.corner.z };
    });
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(this.px(p.x), this.py(p.z)) : g.moveTo(this.px(p.x), this.py(p.z)))); g.closePath();
    g.fillStyle = 'rgba(255,255,255,.14)'; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.5 * this.dpr; g.lineJoin = 'round'; g.fill(); g.stroke();
  }
}
