import type { ArcRotateCamera, Vector3 } from '@babylonjs/core';
import type { RtsCamera } from '../camera';
import { t } from '../i18n';
import { el, fine } from './dom';

/** Um momento grande: o que se lê, para onde a câmara voa, e o que vem depois da cena (uma janela, por exemplo). */
export interface Moment { over: string; title: string; at: () => Vector3; radius: number; alpha?: number; /** Só festa, sem mexer na câmara? */ quiet?: boolean; then?: () => void }

/** Segundos da cena, da ida, da volta, e o rumo que a câmara vai dando à volta do sítio (rad/s). */
export const SCENE = { len: 6.5, there: 1.7, back: 1.1, turn: 0.055 };

interface Stage {
  root: HTMLElement; rig: RtsCamera; cam: ArcRotateCamera;
  /** Pode-se levar a câmara? (ninguém a atacar, nada na mão, nenhuma janela aberta) */
  free(): boolean;
  /** A vila festeja, com sinos e bandeiras. */
  party(m: Moment): void;
  pace(): number; setPace(v: number): void;
}

/**
 * Cenas curtas nos momentos que contam: a câmara aproxima-se, o título aparece por cima da vila em festa e o resto do ecrã
 * sai da frente. Um toque, ou qualquer tecla, salta a cena. Quando não se pode levar a câmara, fica só a festa.
 */
export class Moments {
  private box = el('div', 'moment'); private over = el('small'); private title = el('h2'); private now: { left: number; then: (() => void)[]; pace: number; from: { at: Vector3; radius: number; alpha: number } | null } | null = null;

  constructor(private s: Stage) {
    const words = el('div', 'words'); words.append(this.over, this.title);
    this.box.append(el('i', 'edge'), words, el('span', 'skip', t(fine() ? 'moSkipClick' : 'moSkip')), el('i', 'edge'));
    this.box.setAttribute('role', 'status'); this.box.hidden = true; s.root.append(this.box);
    this.box.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
    this.box.addEventListener('click', e => { e.stopPropagation(); this.skip(); });
    addEventListener('keydown', (e: KeyboardEvent) => { if (this.now && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.skip(); } }, true);
  }

  get on() { return !!this.now; }

  play(m: Moment) {
    const { s } = this;
    s.party(m);
    if (this.now) { if (m.then) this.now.then.push(m.then); return; } // duas novidades de uma vez: uma cena só
    if (m.quiet || !s.free()) { m.then?.(); return; }
    const c = s.cam;
    this.now = { left: SCENE.len, then: m.then ? [m.then] : [], pace: s.pace(), from: m.then ? null : { at: c.target.clone(), radius: c.radius, alpha: c.alpha } };
    this.over.textContent = m.over; this.title.textContent = m.title;
    this.box.hidden = false; void this.box.offsetWidth; s.root.classList.add('cinema');
    s.setPace(1);
    s.rig.flyTo(m.at(), m.radius, m.alpha, SCENE.there);
  }

  sync(dt: number) {
    const n = this.now; if (!n) return;
    n.left -= dt;
    if (SCENE.len - n.left > SCENE.there) this.s.cam.alpha += SCENE.turn * dt;
    if (n.left <= 0) this.end(SCENE.back);
  }

  skip() { if (this.now && SCENE.len - this.now.left > 0.35) this.end(0.55); }

  private end(dur: number) {
    const n = this.now!; this.now = null;
    this.s.root.classList.remove('cinema');
    setTimeout(() => { if (!this.now) this.box.hidden = true; }, 450);
    this.s.setPace(n.pace || 1);
    if (n.from) this.s.rig.flyTo(n.from.at, n.from.radius, n.from.alpha, dur);
    for (const f of n.then) f();
  }
}
