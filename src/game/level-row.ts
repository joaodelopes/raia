import { t } from '../i18n';
import { LEVELS, type Level } from '../sim/levels';

/** Escolha da dificuldade, com uma linha que diz o que muda. Serve ao ecrã de abertura, à campanha e às definições. */
export function levelRow(cur: Level, set: (v: Level) => void): HTMLElement {
  const box = document.createElement('div'), row = document.createElement('div'), name = document.createElement('span'), seg = document.createElement('div'), hint = document.createElement('small');
  box.className = 'level'; row.className = 'row'; seg.className = 'seg'; name.textContent = t('level');
  const show = (v: Level) => { hint.textContent = t(`lh_${v}`); for (const b of seg.querySelectorAll('button')) { const on = b.dataset.level === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
  for (const v of LEVELS) {
    const b = document.createElement('button');
    b.dataset.level = v; b.textContent = t(`lv_${v}`);
    b.onclick = () => { set(v); show(v); };
    seg.append(b);
  }
  row.append(name, seg); box.append(row, hint);
  show(cur);
  return box;
}
