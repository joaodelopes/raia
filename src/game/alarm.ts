import { Matrix, Scene, Vector3 } from '@babylonjs/core';
import type { Game, Vec2 } from '../sim/game';
import { upright } from '../sim/castile';
import { standing, type Raid } from '../sim/war';
import { mainOf } from '../sim/corps';
import type { Stock } from '../sim/data';
import { clock, place, t, tk } from '../i18n';
import { UI } from './icons';

/** Uma coisa que está a acontecer no mapa e que o jogador não pode deixar de ver. */
export interface Hot extends Vec2 {
  id: string;
  /** `loot`: já saquearam e vão-se embora carregados. */
  kind: 'march' | 'fight' | 'siege' | 'loot';
  title: string; text?: string; /** Mais uma linha: a força deles contra a nossa defesa. */ more?: string;
  /** Homens de pé de cada lado, e para que lado pende a luta (0 = eles, 1 = nós). */
  ours?: number; theirs: number; push?: number;
  /** Na vila (e não numa atalaia ao longe)? */
  home: boolean;
  /** Segundos até chegarem. */
  eta?: number;
  /** Direção em que os castelhanos estão virados. */
  yaw?: number;
  raid?: Raid;
  /** Dá para mandar a tropa recuar a meio. */
  flee?: boolean;
}

/** Mercadorias por extenso: «12 madeira, 8 pedra». */
export const goods = (l: Partial<Stock>) => Object.entries(l).filter(([, n]) => n).map(([r, n]) => `${n} ${tk('r_' + r).toLowerCase()}`).join(', ');
/** Para que lado pende a luta: começa pela força de cada um e vai-se decidindo. */
const lean = (ours: number, theirs: number, win: boolean, k: number) => { const a = ours * (win ? 1 : 1 - 0.85 * k), b = theirs * (win ? 1 - 0.95 * k : 1 - 0.3 * k); return a / Math.max(0.01, a + b); };

/** Tudo o que há para ver agora, do mais urgente para o menos. `rival`: nome de quem ataca, na sala. */
export function hotspots(game: Game, rival: (id: string) => string): Hot[] {
  const { s, war, castile: C } = game, out: Hot[] = [], name = (id: number) => tk('b_' + (s.buildings.find(b => b.id === id)?.type ?? 'camara'));
  for (const r of s.raids) {
    const theirs = standing(r), who = r.from ? t('hotRival', { p: rival(r.from) }) : t(r.strength <= 4 ? 'hotBand1' : r.strength <= 10 ? 'hotBand2' : r.strength <= 20 ? 'hotBand3' : 'hotBand4'), at = { id: `r${r.id}`, x: r.x, z: r.z, home: true, raid: r, theirs };
    if (r.fight) {
      const f = r.fight, k = f.t / f.dur, ours = f.relief ? Math.round(r.siege!.relief!.men * (1 - 0.14 * k)) + s.soldiers : (war.absent(r) && !f.field ? 0 : f.parts ? war.engaged(f.parts) : s.soldiers) + (r.from ? 0 : game.trade.allies);
      const mid = f.relief ? r.siege!.relief!.at : at;
      out.push({ ...at, x: mid.x, z: mid.z, kind: 'fight', flee: !f.relief && (!!f.field || !!r.siege?.sortie), title: f.relief ? t('hotRelief') : f.field ? t('hotField') : r.siege ? t('hotSortie') : r.gate ? t('hotWall') : t('hotFight', { b: name(r.targetId) }), ours, push: lean(f.defence, r.strength, f.win, k) });
    } else if (r.booty) out.push({ ...at, kind: 'loot', title: t('hotThief', { x: goods(r.booty) }), eta: war.eta(r) });
    else if (r.siege?.on) out.push({ ...at, kind: 'siege', title: t('hotSiege'), text: t('hotLeft', { t: clock(r.siege.left) }) });
    else { const eta = war.eta(r); out.push({ ...at, kind: 'march', title: who, text: t('hotAt', { t: clock(eta), b: r.gate ? t('hotGate') : name(r.targetId) }), more: r.from ? undefined : `${t('hotForce', { n: r.strength, d: Math.floor(war.defence) })}${r.mix ? `. ${t('hotMostly', { c: tk(`co_${mainOf(r.mix)}_${game.era}`).toLowerCase() })}` : ''}`, eta }); }
  }
  for (const b of C?.s.bands ?? []) {
    const p = C!.post(b.post), at = C!.site(b.post), o = place(b.post);
    if (b.fight) {
      const inside = upright(p.men, b.fight, true), outside = upright(b.men, b.fight, false), mine = b.ours ? outside : inside, foe = b.ours ? inside : outside, k = b.fight.t / b.fight.dur, win = b.fight.win === b.ours;
      out.push({ id: `b${b.id}`, x: at.x, z: at.z, kind: 'fight', title: t('hotPost', { o }), ours: mine, theirs: foe, push: lean(Math.max(1, mine), Math.max(1, foe), win, k), home: false });
    } else if (b.raid) { const eta = C!.assault?.band === b ? C!.assault.seconds : 99; out.push({ id: `b${b.id}`, x: b.x, z: b.z, kind: 'march', title: t('hotPostRaid', { o }), text: t('hotIn', { t: clock(eta) }), theirs: b.men, home: false, eta }); }
  }
  const rank = (h: Hot) => (h.kind === 'fight' ? 0 : h.kind === 'loot' ? 5000 : h.kind === 'siege' ? 2000 : 1000 + (h.eta ?? 0)) + (h.home ? 0 : 500);
  return out.sort((a, b) => rank(a) - rank(b));
}

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
/** Uma incursão só ocupa o meio do ecrã quando já está perto; até lá chega o alfinete no mapa. */
const SOON = 60;

/**
 * As lutas à vista de quem está a fazer outra coisa: um painel ao cimo com os dois lados a perder homens, um alfinete por cima
 * de cada luta (encostado à borda do ecrã, com uma seta, quando ela está fora de vista) e o ecrã com a orla vermelha.
 */
export class Alarm {
  private panel = el('div', 'battle hidden');
  private fleeBtn = el('button', 'go flee hidden') as HTMLButtonElement;
  /** O sino: chama o povo para dentro, ou manda-o de volta ao trabalho. */
  private toll = el('span', 'toll hidden'); private tollBtn = el('button', 'go') as HTMLButtonElement; private tollText = el('small');
  bell: { on: boolean; text: string } | null = null;
  private title = el('b'); private text = el('small'); private more = el('small'); private go = el('span', 'go');
  private ours = el('i', 'ours'); private theirs = el('i', 'theirs'); private bar = el('span', 'tug'); private fill = el('span');
  private pinBox = el('div', 'pins'); private siren = el('div', 'siren');
  private pins = new Map<string, { e: HTMLElement; arrow: HTMLElement; n: HTMLElement; tip: HTMLElement }>();
  private at = new Vector3(); private result = 0; private lost = { ours: -1, theirs: -1 };
  /** Tudo o que há para ver agora (refaz-se em cada frame). */
  hots: Hot[] = [];
  /** Mais uma linha no painel, enquanto se luta. */
  note = '';
  /** O que está agora no painel. */
  top: Hot | null = null;

  constructor(private scene: Scene, private root: HTMLElement, toasts: HTMLElement, private height: (x: number, z: number) => number, private see: (h: Hot) => void, flee: (h: Hot | null) => void, bell: () => void) {
    const ic = el('span', 'ic'); ic.innerHTML = UI.swords;
    const head = el('span', 'head'), words = el('span', 'words'); words.append(this.title, this.text, this.more); head.append(ic, words, this.fleeBtn, this.go);
    this.panel.setAttribute('role', 'button'); this.panel.tabIndex = 0;
    this.fleeBtn.onclick = e => { e.stopPropagation(); flee(this.top); };
    this.bar.append(this.fill); const row = el('span', 'row'); row.append(this.ours, this.bar, this.theirs);
    const ring = el('span', 'ic'); ring.innerHTML = UI.bell; this.tollBtn.append(ring, el('span')); this.tollBtn.onclick = e => { e.stopPropagation(); bell(); }; this.toll.append(this.tollText, this.tollBtn);
    this.panel.append(head, row, this.toll);
    this.panel.onclick = () => { if (this.top) this.see(this.top); };
    toasts.append(this.panel); root.append(this.siren, this.pinBox);
  }

  /** O painel está aberto com um ataque à vila: diz ele se o sino toca. */
  get telling() { return !!this.top?.home && this.result <= 0; }

  /** Quatro vezes por segundo: o que há de novo. */
  update() {
    const { hots } = this;
    if (this.result > 0) return;
    const h = hots.find(q => q.kind !== 'loot' && (q.kind !== 'march' || q.eta! < SOON || (q.home && this.bell?.on))) ?? null, fight = h?.kind === 'fight';
    this.top = h;
    this.panel.classList.toggle('hidden', !h);
    this.root.classList.toggle('fighting', !!fight); // em ecrãs pequenos, os painéis saem da frente da luta
    const near = hots.find(q => q.home && q.kind === 'march');
    this.siren.className = `siren${hots.some(q => q.home && q.kind === 'fight') ? ' on' : near && near.eta! < 20 ? ' soon' : ''}`;
    if (!h) { this.lost = { ours: -1, theirs: -1 }; return; }
    this.panel.className = `battle ${h.kind}`;
    this.title.textContent = h.title; this.text.textContent = h.text ?? (h.home ? this.note : ''); this.more.textContent = h.more ?? ''; this.go.textContent = t(fight ? 'hotGo' : 'hotSee');
    this.fleeBtn.classList.toggle('hidden', !h.flee); this.fleeBtn.textContent = t('retreat');
    this.count('ours', this.ours, h.ours === undefined ? -1 : h.ours, t('hotOurs')); this.count('theirs', this.theirs, h.theirs, t('hotTheirs'));
    this.fill.style.width = `${Math.round((h.push ?? 0) * 100)}%`;
    const b = h.home ? this.bell : null;
    this.toll.classList.toggle('hidden', !b); this.toll.classList.toggle('on', !!b?.on);
    if (b) { this.tollText.textContent = b.text; this.tollBtn.lastElementChild!.textContent = t(b.on ? 'bellOff' : 'bell'); }
  }
  /** Número de homens de um lado; quando cai alguém, dá um salto. */
  private count(side: 'ours' | 'theirs', e: HTMLElement, n: number, label: string) {
    const was = this.lost[side];
    if (n === was) return;
    this.lost[side] = n;
    e.classList.toggle('hidden', n < 0);
    e.textContent = `${label} ${n}`;
    if (was > n && n >= 0) { e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); }
  }

  /** Como acabou: fica uns segundos no sítio do painel (`back`: foi o jogador que mandou recuar). */
  over(won: boolean, text: string, back = false) {
    this.result = 6; this.top = null;
    this.panel.className = `battle ${won ? 'won' : 'lost'}`;
    this.title.textContent = t(won ? 'hotWon' : back ? 'retreat' : 'hotLost'); this.text.textContent = text; this.more.textContent = ''; this.go.textContent = ''; this.fleeBtn.classList.add('hidden'); this.toll.classList.add('hidden');
    this.siren.className = 'siren'; this.lost = { ours: -1, theirs: -1 };
  }

  /** Em cada frame: os alfinetes acompanham a câmara. */
  sync(dt: number) {
    if (this.result > 0 && (this.result -= dt) <= 0) this.update();
    if (!this.hots.length && !this.pins.size) return;
    const eng = this.scene.getEngine(), w = eng.getRenderWidth(), h = eng.getRenderHeight(), W = innerWidth, H = innerHeight, cam = this.scene.activeCamera!, view = cam.viewport.toGlobal(w, h), M = this.scene.getTransformMatrix();
    const on = new Set<string>(), box = (q: string) => { const b = document.querySelector(`#gamehud ${q}`)?.getBoundingClientRect(); return b?.width ? b : undefined; }, left = box('.left'), right = box('.mini') ?? box('.camctl');
    const up = ((cam as { radius?: number }).radius ?? 0) * 0.075; // por cima dos estandartes, que crescem ao longe
    for (const q of this.hots) {
      on.add(q.id);
      const p = this.pin(q);
      this.at.set(q.x, this.height(q.x, q.z) + Math.max(q.kind === 'fight' ? 13 : 10, up), q.z);
      const v = Vector3.Project(this.at, Matrix.IdentityReadOnly, M, view);
      let x = (v.x / w) * W, y = (v.y / h) * H;
      const behind = v.z < 0 || v.z > 1;
      if (behind) { x = W - x; y = H + Math.abs(y); }
      const out = behind || x < 30 || x > W - 30 || y < 118 || y > H - 40;
      if (out) {
        // Fora de vista: encosta-se à borda, na linha que vai do meio do ecrã até lá.
        const cx = W / 2, cy = H / 2, dx = x - cx, dy = y - cy, k = Math.min((cx - 46) / Math.max(1, Math.abs(dx)), (dy < 0 ? cy - 150 : cy - 96) / Math.max(1, Math.abs(dy)));
        x = cx + dx * k; y = cy + dy * k;
        if (left && x < left.right + 34 && y < left.bottom + 34) x = Math.min(cx, left.right + 34);
        if (right && x > right.left - 34 && y > right.top - 34 && y < right.bottom + 34) x = right.left - 34;
        p.arrow.style.transform = `rotate(${Math.atan2(dy, dx)}rad) translateX(27px)`;
      }
      p.e.classList.toggle('out', out);
      p.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    for (const [id, p] of this.pins) if (!on.has(id)) { p.e.remove(); this.pins.delete(id); }
  }
  private pin(q: Hot) {
    let p = this.pins.get(q.id);
    if (!p) {
      const e = el('button', 'fpin'), arrow = el('span', 'arrow'), ic = el('span', 'ic'), n = el('b'), tip = el('small');
      ic.innerHTML = UI.swords; e.append(arrow, ic, n, tip);
      e.onclick = () => { const h = this.hots.find(o => o.id === q.id); if (h) this.see(h); };
      this.pinBox.append(e);
      this.pins.set(q.id, p = { e, arrow, n, tip });
    }
    if (p.e.classList.toggle('loot', q.kind === 'loot') !== (p.e.dataset.loot === '1')) { p.e.dataset.loot = q.kind === 'loot' ? '1' : ''; p.e.querySelector('.ic')!.innerHTML = q.kind === 'loot' ? UI.sack : UI.swords; }
    p.n.textContent = String(q.theirs); p.tip.textContent = q.eta !== undefined ? clock(q.eta) : '';
    p.e.classList.toggle('fight', q.kind === 'fight'); p.e.title = q.title;
    return p;
  }
}
