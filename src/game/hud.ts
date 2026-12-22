import { RESOURCES, BUILDINGS, BuildingType, Resource } from '../sim/data';
import { Game, PlaceError } from '../sim/game';
import { t, tk } from '../i18n';

const ICON: Record<Resource, string> = { madeira: '🪵', pedra: '🪨', cereal: '🌾', farinha: '🥣', pao: '🍞', cortica: '🟫', moeda: '🪙', armas: '🗡️' };
const BICON: Record<BuildingType, string> = {
  castelo: '🏰', casa: '🏠', lenhador: '🪓', pedreira: '⛏️', quinta: '🌾', moinho: '🌬️', padaria: '🥖',
  corticeiro: '🌳', mercado: '⚖️', armeiro: '🛡️', quartel: '⚔️', torre: '🗼'
};

export interface HudCallbacks {
  onPick(type: BuildingType): void;
  onConfirm(): void;
  onCancel(): void;
  onDemolish(id: number): void;
  onSpeed(speed: number): void;
  onNewGame(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Interface do jogo em HTML por cima do mapa: pensada primeiro para dedos. */
export class Hud {
  private res = new Map<Resource, HTMLElement>();
  private pop = el('span'); private sol = el('span');
  private threatFill = el('div', 'fill');
  private menu = el('div', 'panel hidden');
  private info = el('div', 'panel hidden');
  private placeBar = el('div', 'place hidden');
  private placeMsg = el('span');
  private toasts = el('div', 'toasts');
  private speedBtns: HTMLButtonElement[] = [];
  private selected: number | null = null;
  private infoFor: number | null = null;
  private statusEl = el('p', 'status');

  constructor(private game: Game, public cb: HudCallbacks) {
    const root = el('div'); root.id = 'gamehud';
    // Barra de recursos.
    const bar = el('div', 'resbar');
    for (const r of RESOURCES) {
      const chip = el('span', 'chip'); chip.title = tk('r_' + r);
      chip.append(el('i', '', ICON[r]));
      const n = el('b', '', '0'); chip.append(n);
      this.res.set(r, n); bar.append(chip);
    }
    const p = el('span', 'chip'); p.append(el('i', '', '👥'), this.pop); p.title = t('settlers'); bar.append(p);
    const so = el('span', 'chip'); so.append(el('i', '', '🛡'), this.sol); so.title = t('soldiers'); bar.append(so);
    const thr = el('div', 'threat'); thr.title = t('threat');
    thr.append(el('span', 'label', t('threat')), (() => { const tr = el('div', 'track'); tr.append(this.threatFill); return tr; })());
    bar.append(thr);
    root.append(bar);

    // Velocidade.
    const sp = el('div', 'speed');
    [['⏸', 0], ['1×', 1], ['2×', 2], ['4×', 4]].forEach(([label, v]) => {
      const b = el('button', '', String(label)) as HTMLButtonElement;
      b.onclick = () => { cb.onSpeed(v as number); this.setSpeed(v as number); };
      this.speedBtns.push(b); sp.append(b);
    });
    root.append(sp);

    // Botão construir + menu.
    const buildBtn = el('button', 'buildbtn', '🔨 ' + t('build')) as HTMLButtonElement;
    buildBtn.onclick = () => this.toggleMenu();
    root.append(buildBtn);
    this.renderMenu();
    root.append(this.menu, this.info);

    // Barra de colocação (confirmar/cancelar).
    const ok = el('button', 'ok', '✓ ' + t('confirm')) as HTMLButtonElement; ok.onclick = () => cb.onConfirm();
    const no = el('button', 'no', '✕ ' + t('cancel')) as HTMLButtonElement; no.onclick = () => cb.onCancel();
    this.placeBar.append(this.placeMsg, ok, no);
    root.append(this.placeBar, this.toasts);
    document.body.append(root);
    this.setSpeed(1);
  }

  private renderMenu() {
    this.menu.replaceChildren();
    const head = el('div', 'head'); head.append(el('h2', '', t('build')));
    const x = el('button', 'x', '✕') as HTMLButtonElement; x.onclick = () => this.menu.classList.add('hidden');
    head.append(x); this.menu.append(head);
    const grid = el('div', 'grid');
    for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
      const def = BUILDINGS[type];
      if (!def.buildable) continue;
      const card = el('button', 'card') as HTMLButtonElement;
      card.dataset.type = type;
      card.append(el('span', 'big', BICON[type]), el('b', '', tk('b_' + type)));
      const cost = el('small', 'cost', Object.entries(def.cost).map(([r, n]) => `${ICON[r as Resource]}${n}`).join(' '));
      card.append(cost, el('small', 'desc', tk('d_' + type)));
      card.onclick = () => { this.menu.classList.add('hidden'); this.cb.onPick(type); };
      grid.append(card);
    }
    this.menu.append(grid);
    const ng = el('button', 'newgame', t('newGame')) as HTMLButtonElement;
    ng.onclick = () => { if (confirmInline(ng, t('newGameConfirm'))) this.cb.onNewGame(); };
    this.menu.append(ng);
  }

  toggleMenu() { this.info.classList.add('hidden'); this.menu.classList.toggle('hidden'); this.update(); }

  setSpeed(v: number) { this.speedBtns.forEach((b, i) => b.classList.toggle('on', [0, 1, 2, 4][i] === v)); }

  /** Barra de colocação. Com rato basta clicar no mapa; com o dedo escolhe-se o sítio e confirma-se. */
  placing(type: BuildingType | null, err?: PlaceError | 'none' | null, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches) {
    this.placeBar.classList.toggle('hidden', !type);
    if (!type) return;
    const def = BUILDINGS[type];
    this.placeMsg.textContent = err === 'cost' ? `${t('missing')}: ${(Object.keys(def.cost) as Resource[]).filter(r => this.game.s.stock[r] < def.cost[r]!).map(r => `${Math.ceil(def.cost[r]! - this.game.s.stock[r])} ${ICON[r]}`).join(' ')}`
      : err === 'none' ? t('noSpot') : err ? tk('e_' + err) : mouse ? t('clickToPlace') : err === null ? '' : t('tapToPlace');
    this.placeMsg.classList.toggle('bad', !!err);
    const ok = this.placeBar.querySelector('.ok') as HTMLButtonElement;
    ok.disabled = err !== null;
    ok.classList.toggle('hidden', mouse);
  }

  select(id: number | null) {
    this.selected = id;
    this.infoFor = null;
    this.info.classList.toggle('hidden', id === null);
    if (id !== null) this.menu.classList.add('hidden');
    this.update();
  }

  toast(msg: string, kind: 'info' | 'bad' | 'good' = 'info') {
    const e = el('div', `toast ${kind}`, msg);
    this.toasts.prepend(e);
    setTimeout(() => e.classList.add('out'), 4500);
    setTimeout(() => e.remove(), 5200);
    while (this.toasts.children.length > 4) this.toasts.lastChild!.remove();
  }

  update() {
    const s = this.game.s;
    for (const r of RESOURCES) this.res.get(r)!.textContent = String(Math.floor(s.stock[r]));
    this.pop.textContent = `${s.settlers} (${this.game.idle} ${t('idle')}) / ${this.game.housing}`;
    this.sol.textContent = String(s.soldiers);
    this.threatFill.style.width = `${Math.min(100, s.threat)}%`;
    // Cartões do menu: esbatidos se não houver materiais.
    this.menu.querySelectorAll<HTMLButtonElement>('.card').forEach(c => {
      c.classList.toggle('poor', !this.game.affordable(BUILDINGS[c.dataset.type as BuildingType].cost));
    });
    if (this.selected !== null) this.renderInfo();
  }

  private renderInfo() {
    const b = this.game.s.buildings.find(q => q.id === this.selected);
    if (!b) { this.select(null); return; }
    const def = BUILDINGS[b.type];
    let status: string;
    if (b.built < 1) status = `${t('st_building')} ${Math.floor(b.built * 100)}%`;
    else if (b.workers < def.workers) status = t('st_noWorker');
    else if (b.working) status = `${t('st_working')} ${def.cycle ? Math.floor((b.progress / def.cycle) * 100) : 0}%`;
    else if (def.inputs) status = t('st_waiting');
    else status = t('st_idle');
    const io = (o?: Partial<Record<Resource, number>>) => o ? Object.entries(o).map(([r, n]) => `${n}${ICON[r as Resource]}`).join(' + ') : '';
    const flow = def.inputs || def.outputs ? `${io(def.inputs)}${def.inputs ? ' → ' : ''}${def.recruits ? '🛡' : io(def.outputs)}${def.cycle ? ` / ${def.cycle}s` : ''}` : '';
    this.statusEl.textContent = status;
    if (this.infoFor === b.id) return; // só o estado muda; não refaz botões (mantém confirmações armadas)
    this.infoFor = b.id;
    this.info.replaceChildren();
    const head = el('div', 'head'); head.append(el('h2', '', `${BICON[b.type]} ${tk('b_' + b.type)}`));
    const x = el('button', 'x', '✕') as HTMLButtonElement; x.onclick = () => this.select(null);
    head.append(x);
    this.info.append(head, el('p', 'desc', tk('d_' + b.type)), this.statusEl);
    if (flow) this.info.append(el('p', 'flow', flow));
    if (b.type !== 'castelo') {
      const d = el('button', 'demolish', t('demolish')) as HTMLButtonElement;
      d.onclick = () => { if (confirmInline(d, t('demolish') + '?')) { this.cb.onDemolish(b.id); this.select(null); } };
      this.info.append(d);
    }
  }
}

/** Confirmação sem diálogos do browser: o primeiro toque arma, o segundo confirma. */
function confirmInline(btn: HTMLButtonElement, question: string): boolean {
  if (btn.dataset.armed === '1') { btn.dataset.armed = ''; return true; }
  const orig = btn.textContent;
  btn.dataset.armed = '1'; btn.textContent = question; btn.classList.add('armed');
  setTimeout(() => { btn.dataset.armed = ''; btn.textContent = orig; btn.classList.remove('armed'); }, 3000);
  return false;
}
