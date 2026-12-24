import { Matrix, Vector3, type Scene } from '@babylonjs/core';
import type { Game } from '../sim/game';
import type { Lot } from '../sim/grid';
import type { BuildingType } from '../sim/data';
import { GUIDE, GuideLine, type Watch } from '../sim/guide';
import { keepGuide } from '../guide';
import { getLang, t, tk } from '../i18n';
import type { Hud, Tool } from './hud';
import { UI } from './icons';

/** O que o guia precisa de saber e de mandar fazer no jogo. */
export interface GuideHooks {
  watch(): Watch;
  /** O que está na mão para pôr no mapa. */
  hand(): BuildingType | Tool | null;
  pick(type: BuildingType): void;
  road(): void;
  /** Larga o que está na mão. */
  drop(): void;
  /** Mostra o edifício já encaixado neste lote. */
  aim(l: Lot): void;
  look(x: number, z: number, radius: number): void;
  height(x: number, z: number): number;
  speed(): number;
  cheer(): void;
  /** Acabou (`skipped`: o jogador saltou-o). */
  over(skipped: boolean): void;
}

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const button = (cls: string, text: string, go: () => void) => { const b = el('button', cls, text) as HTMLButtonElement; b.onclick = go; return b; };
/** Segundos sem avançar até o guia se oferecer para mostrar, e quanto dura o «Muito bem!». */
const STUCK = 12, BRAVO = 1.1;

/** Onde fica bem cada edifício, em quadrados a contar da Câmara: à frente dela, com espaço para as ruas entre uns e outros. */
const PLACES: Partial<Record<BuildingType, [number, number][]>> = {
  lenhador: [[-9, -5]], pedreira: [[9, -5]], casa: [[-5, -10], [5, -10]], quinta: [[12, -15]], padaria: [[0, -15]]
};

/** Mestre Vasco: chapéu de aba larga, bigode e lenço ao pescoço. */
const FACE = `<svg viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg"><circle cx="28" cy="28" r="28" fill="#7fb7d6"/><path d="M0 40c8-6 16-7 28-7s20 1 28 7v16H0Z" fill="#9fb552"/><clipPath id="gface"><circle cx="28" cy="28" r="28"/></clipPath><g clip-path="url(#gface)"><path d="M8 58c1-11 8-15 20-15s19 4 20 15Z" fill="#f4efe2"/><path d="M19 43h18l-3 6-6 5-6-5Z" fill="#d1412c"/><path d="M26 50l2 8 3-8Z" fill="#b02f1e"/><path d="M22 36h12v7c-2 3-10 3-12 0Z" fill="#d79a6c"/></g><path d="M16 24c0-6 24-6 24 0 1 12-4 18-12 18s-13-6-12-18Z" fill="#edb98a"/><circle cx="15.6" cy="29" r="2.6" fill="#e3a877"/><circle cx="40.4" cy="29" r="2.6" fill="#e3a877"/><path d="M16.5 25c-1 6 0 8 1.5 11 1 3 5 6.5 10 6.5s9-3.5 10-6.5c1.5-3 2.5-5 1.5-11 2 12-1 20.5-11.5 20.5S14.5 37 16.5 25Z" fill="#6b4a34"/><circle cx="22.7" cy="28" r="1.7" fill="#2b2019"/><circle cx="33.3" cy="28" r="1.7" fill="#2b2019"/><path d="M19.5 24.5q3-2 6 0M30.5 24.5q3-2 6 0" stroke="#5a3d2b" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M28 28.5c2.5 3 2.5 5 0 5s-2.5-1-1.5-2.5" fill="#e09f70"/><path d="M28 34.5c3-2 7-1.5 8.5 2-3 .8-6 1.2-8.5-.2-2.5 1.4-5.5 1-8.5.2 1.5-3.5 5.5-4 8.5-2Z" fill="#5a3d2b"/><path d="M24.5 38.3q3.5 2 7 0" stroke="#a84c36" stroke-width="1.4" fill="none" stroke-linecap="round"/><ellipse cx="28" cy="20.5" rx="22" ry="4.6" fill="#2d2a2b"/><path d="M15.5 19.5C16 8 21 6.5 28 6.5S40 8 40.5 19.5c-5 2.4-20 2.4-25 0Z" fill="#3b3738"/><path d="M15.5 19.5l.3-3.6c6 2.2 18.4 2.2 24.4 0l.3 3.6c-5 2.4-20 2.4-25 0Z" fill="#d9a441"/></svg>`;
/** O gesto a fazer, desenhado: rato ou dedos. */
const HAND = '<path d="M20 20v-8.5a2.5 2.5 0 0 1 5 0V18l7 1.5c2 .5 3 2 2.7 4L33.5 31h-11L15.5 23.5c-1.5-2 1-4 2.8-2.5Z" fill="#fff" stroke="#20302a" stroke-width="1.6" stroke-linejoin="round"/>';
const MOUSE = (on: 'left' | 'wheel') => `<path d="M24 8a9 9 0 0 0-9 9v8a9 9 0 0 0 18 0v-8a9 9 0 0 0-9-9Z" fill="#fff" stroke="#20302a" stroke-width="1.6"/>${on === 'left' ? '<path d="M23.2 8.5A8.4 8.4 0 0 0 15.7 17v1.5h7.5Z" fill="#ffc145"/>' : ''}<path d="M24 8.5V18M15.5 18.5h17" stroke="#20302a" stroke-width="1.4"/><rect class="wh" x="22" y="11" width="4" height="7" rx="2" fill="${on === 'wheel' ? '#ffc145' : '#cfd6d2'}" stroke="#20302a" stroke-width="1.2"/>`;
const WAYS = '<path class="ways" d="M4 38h40M8.5 34 4 38l4.5 4M39.5 34l4.5 4-4.5 4" fill="none" stroke="#ffc145" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
const DEMO: Record<string, string> = {
  drag: `<g class="slide">${MOUSE('left')}</g>${WAYS}`, wheel: MOUSE('wheel'), drag_t: `<g class="slide">${HAND}</g>${WAYS}`,
  wheel_t: '<path d="M14 34 5 40M5 34.5V40h6M34 10l9-6M43 9.5V4h-6" fill="none" stroke="#ffc145" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><g fill="#fff" stroke="#20302a" stroke-width="1.6"><circle class="in" cx="18" cy="29" r="6.5"/><circle class="out" cx="30" cy="15" r="6.5"/></g>'
};

/**
 * O guia dos primeiros minutos: um cartão no sítio dos objetivos, um anel à volta do que se há de tocar e uma seta no chão
 * onde fica bem o edifício. Os painéis do jogo vão aparecendo à medida que fazem falta.
 */
export class Guide {
  readonly card = el('section', 'guide glass');
  private ring = el('div', 'gring hidden'); private soft = el('div', 'gring soft hidden'); private arrow = el('div', 'garrow hidden');
  private line: GuideLine;
  private key = ''; private stuck = 0; private bravo = 0; private over = false;
  /** Sítio que a seta mostra, e para que edifício é. */
  private lot: Lot | null = null; private lotFor = '';
  private target: HTMLElement | null = null; private second: HTMLElement | null = null;
  private at = new Vector3();
  private touch = matchMedia('(pointer: coarse)').matches;

  /** `calm`: a vila já vai adiantada, por isso não se esconde nada do ecrã. */
  constructor(private game: Game, private hud: Hud, private scene: Scene, private on: GuideHooks, start = 0, private calm = false) {
    this.line = new GuideLine(game, start);
    this.arrow.innerHTML = '<svg viewBox="0 0 40 52" width="40" height="52"><path d="M20 50 4 29h9V4h14v25h9Z" fill="#ffc145" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';
    hud.root.classList.add('guiding');
    hud.addGuide(this.card, this.ring, this.soft, this.arrow);
    this.enter();
  }

  /** O que já se pode ver no ecrã; com Castela à porta ou a vila adiantada, tudo menos os objetivos, que ficam no sítio deste cartão. */
  private reveal() {
    const all = this.calm || this.game.s.raids.length > 0, shown = this.line.shown, had = this.hud.guided('build');
    for (const p of ['build', 'time', 'food', 'castile', 'goals'] as const) this.hud.root.classList.toggle('see-' + p, (all && p !== 'goals') || shown.includes(p));
    if (!had && this.hud.guided('build')) this.hud.openBuild();
  }

  private enter() {
    this.key = ''; this.stuck = this.bravo = 0; this.lot = null; this.lotFor = '';
    if (!this.line.step) { this.end(false); return; }
    keepGuide(this.line.step.id);
    this.reveal();
    if (this.line.step.id === 'objetivos') this.hud.unfold();
    this.update(0);
  }

  end(skipped: boolean) {
    if (this.over) return;
    this.over = true;
    keepGuide(null);
    this.hud.root.classList.remove('guiding', 'see-build', 'see-time', 'see-food', 'see-castile', 'see-goals');
    this.hud.addGuide(null); this.hud.fold();
    this.on.over(skipped);
  }

  /** Quatro vezes por segundo. */
  update(dt: number) {
    if (this.over) return;
    if (this.bravo > 0) { if ((this.bravo -= dt) <= 0) { this.line.next(); this.enter(); } return; }
    const step = this.line.step!;
    if (this.line.look(this.on.watch())) {
      if (step.read) { this.line.next(); this.enter(); return; }
      this.bravo = BRAVO; this.target = this.second = this.lot = null; this.key = '';
      if (step.id === 'estrada') this.on.drop();
      this.on.cheer(); this.render('bravo', '');
      return;
    }
    if (this.game.s.raids.length) this.reveal();
    const hand = this.on.hand(), wants = this.line.wants, lacks = this.line.lacks, tool = step.id === 'estrada';
    this.target = this.second = null;
    let act = '', show = false;
    if (wants && hand === wants.type) {
      act = t(this.touch ? 'go_place_t' : 'go_place'); show = true;
      this.suggest(wants.type, wants.have);
      const ok = this.hud.root.querySelector<HTMLButtonElement>('.place button.primary');
      if (ok && !ok.disabled) { this.target = ok; act = t('go_confirm'); }
    } else if (hand && (wants ? hand !== wants.type : !tool || hand !== 'rua')) {
      // Tem outra coisa na mão: primeiro larga-a.
      act = t('go_drop'); this.target = this.hud.root.querySelector('.place button:last-child');
    } else if (wants && lacks.length) {
      act = t('go_wait', { x: lacks.map(([r, n]) => `${n} ${tk('r_' + r).toLowerCase()}`).join(', ') });
      if (this.on.speed() < 2) this.target = this.fast();
    } else if (wants || (tool && hand !== 'rua')) {
      const [e, go] = this.hud.wayTo(wants ? wants.type : 'rua'); this.target = e; act = go; show = true;
      if (step.id === 'pedreira') this.second = this.hud.root.querySelector('.top .group');
      if (step.id === 'casas') this.second = this.hud.root.querySelector('.top .people');
    } else if (tool) act = t(this.touch ? 'go_estrada_t' : 'go_estrada');
    else if (step.id === 'obra') { const slow = this.on.speed() < 2; act = t(slow ? 'go_obra' : 'go_obra2'); if (slow) this.target = this.fast(); this.second = this.hud.root.querySelector('.tools .undo'); }
    else if (step.id === 'castela') { this.target = this.hud.root.querySelector('.raid'); this.second = this.hud.root.querySelector('.mini:not(.shut)'); }
    else if (step.id === 'objetivos') this.target = this.hud.root.querySelector('.goals');
    else { act = t(this.touch ? `go_${step.id as 'mover' | 'zoom'}_t` : `go_${step.id as 'mover' | 'zoom'}`); show = true; }
    if (!wants || hand !== wants.type) { this.lot = null; this.lotFor = ''; }
    // Fez alguma coisa: volta a contar o tempo até oferecer ajuda.
    if (!this.key.startsWith(`${step.id}|${act}`)) this.stuck = 0;
    this.stuck += dt;
    this.render(step.id, act, show && this.stuck > STUCK);
  }

  private fast() { return this.hud.root.querySelector<HTMLElement>('.speed button:nth-child(3)'); }

  /** O melhor sítio para este edifício: a seta aponta para lá, e a câmara vai ter com ele se estiver fora de vista. */
  private suggest(type: BuildingType, n: number) {
    const key = type + n;
    if (this.lotFor === key && (!this.lot || !this.game.lotError(this.lot))) return;
    this.lotFor = key;
    this.lot = this.spot(type, n);
    if (!this.lot) return;
    const p = this.project(this.lot), W = innerWidth, H = innerHeight, r = this.on.watch().radius;
    if (!p || p.x < W * 0.12 || p.x > W * 0.88 || p.y < Math.max(130, H * 0.25) || p.y > H * 0.72 || r > 320 || r < 100) this.on.look(this.lot.x, this.lot.z, Math.max(130, Math.min(170, r)));
  }

  /** Se for este o edifício que o guia está a pedir, o sítio que ele escolhe. */
  spotFor(type: BuildingType): Lot | null { const w = !this.over && !this.bravo ? this.line.wants : null; return w?.type === type ? this.spot(type, w.have) : null; }
  private spot(type: BuildingType, n: number): Lot | null {
    const at = PLACES[type]?.[n], c = at && this.game.grid.center(...at), { x, z } = this.game.hall;
    return (c && this.game.findSpot(type, c.x, c.z, 70)) ?? this.game.findSpot(type, x, z, 300);
  }

  private project(q: { x: number; z: number }) {
    const eng = this.scene.getEngine(), w = eng.getRenderWidth(), h = eng.getRenderHeight(), cam = this.scene.activeCamera!;
    this.at.set(q.x, this.on.height(q.x, q.z) + 1, q.z);
    const v = Vector3.Project(this.at, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), cam.viewport.toGlobal(w, h));
    return v.z < 0 || v.z > 1 ? null : { x: (v.x / w) * innerWidth, y: (v.y / h) * innerHeight };
  }

  /** O guia faz o gesto por ele, até onde só falta decidir. */
  private help() {
    const step = this.line.step!, wants = this.line.wants, hand = this.on.hand();
    this.stuck = 0;
    if (wants && hand !== wants.type) this.on.pick(wants.type);
    else if (wants && this.lot) { this.on.look(this.lot.x, this.lot.z, 130); this.on.aim(this.lot); }
    else if (step.id === 'estrada') this.on.road();
    else this.line.pass();
  }

  private render(id: string, act: string, stuck = false) {
    const step = this.line.step!, wants = this.line.wants, key = `${id}|${act}|${stuck}|${wants?.type}${wants?.have}|${getLang()}|${this.game.s.goal}`;
    if (key === this.key) return;
    const fresh = !this.key.startsWith(id + '|');
    this.key = key;
    const head = el('div', 'gh'), face = el('i', 'face'), who = el('div'), n = this.line.at + 1;
    face.innerHTML = FACE;
    who.append(el('small', '', `${t('guideWho')} · ${t('guideN', { n, of: GUIDE.length })}`), el('h2', '', id === 'bravo' ? t('guideBravo') : tk('gd_' + step.id)));
    head.append(face, who);
    const bar = el('div', 'gbar'); GUIDE.forEach((_, i) => bar.append(el('i', i < n - 1 || (i === n - 1 && id === 'bravo') ? 'on' : i === n - 1 ? 'now' : '')));
    this.card.classList.toggle('bravo', id === 'bravo');
    if (fresh) { this.card.classList.remove('fresh'); void this.card.offsetWidth; this.card.classList.add('fresh'); }
    if (id === 'bravo') { const c = el('i', 'ok'); c.innerHTML = UI.check; head.append(c); this.card.replaceChildren(head, bar); return; }
    const s = this.game.s, body = el('div', 'gb'), foot = el('div', 'gf');
    const why = step.id === 'pao' && wants ? tk('gx_' + wants.type) : step.id === 'objetivos' && s.goal ? t('gx_objetivos1', { n: s.goal }) : step.id === 'casas' ? t('gx_casas', { p: Math.floor(s.settlers + s.soldiers), h: this.game.housing })
      : tk('gx_' + step.id) + (step.id === 'castela' && this.hud.root.querySelector('.mini:not(.shut)') ? ` ${t('gx_castelaMapa')}` : '');
    body.append(el('p', '', why));
    const demo = { mover: 'drag', zoom: 'wheel', estrada: this.on.hand() === 'rua' ? 'drag' : '' }[step.id as 'mover'];
    // Várias coisas a fazer no mesmo passo: vê-se o que já está.
    if (step.build && (step.build.length > 1 || step.build[0][1] > 1)) {
      const row = el('div', 'gt');
      for (const [type, of] of step.build) for (let k = 0; k < of; k++) { const ok = this.game.count(type, false) > k, i = el('span', ok ? 'done' : ''); i.innerHTML = ok ? UI.check : ''; i.append(tk('b_' + type)); row.append(i); }
      body.append(row);
    }
    if (act) {
      const go = el('p', 'go'); if (demo) { const d = el('i', 'demo'); d.innerHTML = `<svg viewBox="0 0 48 44">${DEMO[demo + (this.touch ? '_t' : '')]}</svg>`; go.append(d); }
      go.append(el('b', '', act)); body.append(go);
    }
    foot.append(button('skip', t('guideSkip'), () => this.end(true)));
    if (step.read) foot.append(button('primary', t(this.line.at === GUIDE.length - 1 ? 'guideEnd' : 'guideRead'), () => { this.line.pass(); this.update(0); }));
    else {
      if (step.later) foot.append(button('ghost', t('guideLater'), () => { this.line.next(); this.enter(); }));
      if (stuck) foot.append(button('primary', t(step.id === 'mover' || step.id === 'zoom' ? 'guideNext' : 'guideShow'), () => this.help()));
    }
    this.card.replaceChildren(head, bar, body, foot);
  }

  /** Em cada frame: o anel e a seta acompanham o que mostram. */
  sync() {
    if (this.over) return;
    const quiet = this.hud.modalOpen || this.hud.root.classList.contains('fighting');
    this.place(this.ring, quiet ? null : this.target); this.place(this.soft, quiet ? null : this.second);
    const p = !quiet && this.lot && !this.target ? this.project(this.lot) : null;
    this.arrow.classList.toggle('hidden', !p);
    if (p) this.arrow.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
  }
  private place(ring: HTMLElement, e: HTMLElement | null) {
    const r = e?.isConnected ? e.getBoundingClientRect() : null, on = !!r && r.width > 0 && r.right > 0 && r.left < innerWidth;
    ring.classList.toggle('hidden', !on);
    if (!on) return;
    const pad = 3;
    ring.style.transform = `translate(${(r!.left - pad).toFixed(1)}px, ${(r!.top - pad).toFixed(1)}px)`;
    ring.style.width = `${r!.width + 2 * pad}px`; ring.style.height = `${r!.height + 2 * pad}px`;
    ring.style.borderRadius = `${(parseFloat(getComputedStyle(e!).borderRadius) || 10) + pad}px`;
  }
}
