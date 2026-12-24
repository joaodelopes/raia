import { BUILDINGS } from '../sim/data';
import type { Game } from '../sim/game';
import { store } from '../store';
import { t, tk } from '../i18n';
import { button, el, icon } from './dom';
import { RES_ICON, UI } from './icons';

/** Os sítios a que os botões de baixo levam. */
export type Place = 'construir' | 'trocas' | 'tropa' | 'fronteira' | 'rivais';
const LOOK: Record<Place, string> = { construir: UI.hammer, trocas: UI.again, tropa: RES_ICON.soldado, fronteira: UI.flag, rivais: UI.people };
const SEEN = 'raia.visto';
/** Segundos de jogo a partir dos quais um botão aparece mesmo que ainda não tenha feito falta. */
const LATEST = { trocas: 420, fronteira: 660 };

/**
 * Os botões grandes em baixo: cada um abre um painel e diz o que lá se faz. Os que ainda não servem para nada não se
 * mostram; quando um aparece, um balão explica para que é.
 */
export class Rail {
  readonly root = el('nav', 'rail glass');
  readonly bubble = el('div', 'railtip glass hidden');
  private at = new Map<Place, HTMLButtonElement>();
  private open = new Set<Place>(['construir']);
  private queue: Place[] = [];
  private telling: Place | null = null;
  private first = true;

  constructor(private game: Game, private places: Place[], private pick: (p: Place) => void) {}

  /** (Re)faz os botões, na língua de agora. */
  render(): HTMLElement[] {
    this.at.clear();
    this.root.replaceChildren(...this.places.map(p => {
      const b = button('', tk('nav_' + p), () => { this.hush(); this.pick(p); }, LOOK[p], tk('navWhat_' + p));
      b.dataset.go = p; b.append(el('i', 'n'));
      this.at.set(p, b);
      return b;
    }));
    if (this.telling) this.tell(this.telling);
    this.show();
    return [this.root, this.bubble];
  }
  button(p: Place) { return this.at.get(p) ?? null; }
  get unlocked(): ReadonlySet<Place> { return this.open; }
  has(p: Place) { return this.open.has(p); }

  /** Já faz falta? */
  private needed(p: Place): boolean {
    const g = this.game, s = g.s, C = g.castile;
    if (p === 'construir' || p === 'rivais') return true;
    if (p === 'trocas') return g.count('mercado', false) > 0 || s.trade.done > 0 || !!s.trade.ask || s.time > LATEST.trocas;
    if (p === 'tropa') return g.s.buildings.some(b => BUILDINGS[b.type].trains) || g.ranks > 2 || g.war.foes.length > 0 || s.raidCount > 0;
    return !!C && (g.camps().length > 0 || C.s.posts.some(q => q.side !== 'livre') || s.raidCount > 0 || s.time > LATEST.fronteira);
  }
  /** Mostra um botão já, porque um aviso ou um objetivo leva para lá. */
  unlock(p: Place) { if (this.open.has(p) || !this.places.includes(p)) return; this.open.add(p); this.show(); }

  private show() { for (const [p, b] of this.at) b.classList.toggle('hidden', !this.open.has(p)); }
  /** Marca o que está aberto. */
  mark(p: Place | null) { for (const [q, b] of this.at) { b.classList.toggle('on', p === q); b.setAttribute('aria-pressed', String(p === q)); } }
  /** Um número no canto do botão, e um ponto dourado se houver lá que fazer. */
  badge(p: Place, text: string, want = false) {
    const b = this.at.get(p), n = b?.querySelector('.n');
    if (!b || !n) return;
    if (n.textContent !== text) n.textContent = text;
    b.classList.toggle('want', want);
  }

  private get seen(): string[] { try { return JSON.parse(store.get(SEEN) ?? '[]'); } catch { return []; } }
  /** `quiet`: agora não é altura de explicar nada (guia, janela aberta, luta). */
  update(quiet: boolean) {
    for (const p of this.places) if (!this.open.has(p) && this.needed(p)) {
      this.open.add(p);
      if (!this.first && !this.seen.includes(p)) this.queue.push(p);
    }
    this.first = false;
    this.show();
    if (!quiet && !this.telling && this.queue.length) this.tell(this.queue.shift()!);
    this.bubble.classList.toggle('hidden', !this.telling || quiet);
  }
  private tell(p: Place) {
    this.telling = p;
    const head = el('b', '', t('navNew', { x: tk('nav_' + p) }));
    this.bubble.replaceChildren(head, el('p', '', tk('navWhat_' + p)), button('fix', t('gotIt'), () => this.hush()));
    this.aim();
  }
  /** O balão fica por cima do botão de que fala. */
  aim() {
    const b = this.telling && this.at.get(this.telling);
    if (!b) return;
    const r = b.getBoundingClientRect(), w = Math.min(290, innerWidth - 20), x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    this.bubble.style.left = `${x}px`; this.bubble.style.width = `${w}px`; this.bubble.style.setProperty('--tip', `${r.left + r.width / 2 - x}px`);
  }
  private hush() {
    if (!this.telling) return;
    const p = this.telling, l = this.seen;
    if (!l.includes(p)) store.set(SEEN, JSON.stringify([...l, p]));
    this.telling = null; this.bubble.classList.add('hidden');
  }
}

/** A primeira linha de cada painel: para que serve isto. */
export const lead = (p: Place, close: () => void) => {
  const row = el('div', 'plead'), text = el('div');
  text.append(el('b', '', tk('nav_' + p)), el('p', '', tk('navWhat_' + p)));
  row.append(icon(LOOK[p]), text, button('icon', '', close, UI.close, t('close')));
  return row;
};
