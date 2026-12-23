import { t, tk } from '../i18n';
import { el } from './dom';

/** O que se explica, por ordem: onde está, o texto e de que lado fica a etiqueta. */
const LABELS: [string, string, 'below' | 'above' | 'right'][] = [
  ['.top .bar:first-child', 'hpStore', 'below'], ['.top .people', 'hpPeople', 'below'], ['.top .star', 'hpStar', 'below'], ['.top .shield', 'hpShield', 'below'], ['.top .grit', 'hpGrit', 'below'], ['.top .raid', 'hpRaid', 'below'],
  ['.left .era', 'hpEra', 'right'], ['.left .goals', 'hpGoals', 'right'], ['.left .advice', 'hpAdvice', 'right'], ['.left .door:not(.hidden)', 'hpDoor', 'right'],
  ['.deck .speed', 'hpSpeed', 'above'], ['.deck .tools', 'hpTools', 'above'], ['.mini:not(.shut)', 'hpMini', 'above'], ['.camctl', 'hpCam', 'above'],
  ['.rail [data-go=construir]', 'hpBuild', 'above'], ['.rail [data-go=trocas]', 'hpTrade', 'above'], ['.rail [data-go=tropa]', 'hpTroop', 'above'], ['.rail [data-go=fronteira]', 'hpBorder', 'above'], ['.rail [data-go=rivais]', 'hpRivals', 'above']
];
interface Box { l: number; t: number; r: number; b: number }
const hits = (a: Box, b: Box) => a.l < b.r + 4 && a.r > b.l - 4 && a.t < b.b + 4 && a.b > b.t - 4;

/**
 * O ecrã explicado: uma etiqueta em cada coisa que se vê, com um traço até ela. Um clique em qualquer lado fecha.
 * Em ecrãs pequenos, onde as etiquetas se tapavam umas às outras, é uma lista numerada.
 */
export class Helper {
  private layer: HTMLElement | null = null;
  constructor(private root: HTMLElement) {}
  get on() { return !!this.layer; }
  close() { if (!this.layer) return false; this.layer.remove(); this.layer = null; return true; }
  toggle() { if (!this.close()) this.show(); }

  show() {
    const layer = el('div', 'helper'), taken: Box[] = [], list: [HTMLElement, DOMRect, string][] = [], W = innerWidth, H = innerHeight;
    this.close(); this.layer = layer; layer.onclick = () => this.close();
    document.body.append(layer);
    const seen = LABELS.flatMap(([css, key, side]) => {
      const e = this.root.querySelector<HTMLElement>(css), r = e?.getBoundingClientRect();
      return e && r && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' ? [{ r, key, side }] : [];
    });
    const small = W < 1024 || H < 620;
    seen.forEach(({ r, key, side }, i) => {
      const mark = el('i', 'hmark'); mark.style.cssText = `left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px`; layer.append(mark);
      const [title, text] = tk(key).split('|');
      if (small) {
        const n = el('i', 'hnum', String(i + 1)); n.style.left = `${Math.max(2, Math.min(W - 24, r.left - 6))}px`; n.style.top = `${Math.max(2, r.top - 8)}px`; layer.append(n);
        list.push([mark, r, `${title}|${text}`]);
        return;
      }
      const tag = el('div', 'htag'); tag.append(el('b', '', title), el('span', '', text)); layer.append(tag);
      const w = tag.offsetWidth, h = tag.offsetHeight, cx = r.left + r.width * (r.width > 420 ? 0.7 : 0.5);
      let x = side === 'right' ? r.right + 14 : cx - w / 2, y = side === 'below' ? r.bottom + 14 : side === 'above' ? r.top - h - 14 : r.top + Math.min(8, r.height / 2);
      x = Math.max(8, Math.min(W - w - 8, x));
      // Se já lá estiver outra, afasta-se mais um bocado.
      const box = () => ({ l: x, t: y, r: x + w, b: y + h });
      for (let k = 0; k < 12 && taken.some(q => hits(box(), q)); k++) { const q = taken.find(o => hits(box(), o))!; y = side === 'above' ? q.t - h - 8 : q.b + 8; }
      y = Math.max(8, Math.min(H - h - 8, y));
      taken.push(box());
      tag.style.transform = `translate(${x}px, ${y}px)`;
      const line = el('i', 'hline'), ax = Math.max(x + 12, Math.min(x + w - 12, side === 'right' ? r.right : cx)), up = side === 'below', from = up ? r.bottom + 3 : side === 'above' ? y + h : 0, to = up ? y : r.top - 3;
      if ((side === 'below' || side === 'above') && to > from) { line.style.cssText = `left:${ax}px;top:${from}px;height:${to - from}px`; layer.append(line); }
    });
    if (small) {
      const sheet = el('div', 'hlist glass'); sheet.append(el('h3', '', t('hpTitle')));
      list.forEach(([, , text], i) => { const [a, b] = text.split('|'), r = el('p'); r.append(el('i', 'hnum', String(i + 1)), el('b', '', `${a} `), b); sheet.append(r); });
      layer.append(sheet);
    } else { const foot = el('div', 'hfoot', t('hpClose')); layer.append(foot); }
  }
}
