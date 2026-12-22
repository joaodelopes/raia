import { clock, landName, applyI18n, getLang, setLang, t, type Key } from '../i18n';
import { openRoom, type NoRoom } from '../net/channel';
import { LAND_MAX, Session, cleanName, type Ticket } from '../net/session';
import type { GameState } from '../sim/game';
import { SEATS, seatLetter } from '../sim/seats';
import { CHAPTERS, chapterOf, inherited, type ChapterId } from '../sim/chapters';
import { chapterSave, won } from '../campaign';
import { CHAPTER_MAPS } from '../maps';
import type { Resource, Stock } from '../sim/data';
import { level, setLevel, wonLevels } from '../level';
import { store } from '../store';
import type { Terrain } from '../terrain';
import { RES_ICON, UI } from './icons';
import { levelRow } from './level-row';

const params = new URLSearchParams(location.search);
/** Quem sou eu na sala: fica guardado, para o lugar continuar meu se a página fechar (`?eu=` serve para experimentar). */
const me = (() => {
  const id = params.get('eu') ?? store.get('raia.id') ?? Math.random().toString(36).slice(2, 14).padEnd(12, '0');
  if (!params.has('eu')) store.set('raia.id', id);
  return id;
})();
const own = (key: string) => (params.has('eu') ? `${key}.${me}` : key);
export const ROOM_KEY = own('raia.sala.v1');
const NAME_KEY = own('raia.nome'), LAND_KEY = own('raia.terra');
/** Ao recarregar a página de propósito, salta-se a abertura: 'solo' e 'cap:<id>' seguem para o jogo, 'sala' volta à partida, 'campanha' abre a escolha de capítulo. */
export const again = (where: 'solo' | 'sala' | 'campanha' | `cap:${ChapterId}` | null) => { if (where) store.set('raia.volta', where); location.reload(); };
export const SOLO_KEYS = ['raia.save.v3', 'raia.save.v2'];
/** `gap`: segundos de partida que esta vila não viveu (entrou a meio ou esteve fora). */
export interface RoomSave { ticket: Ticket; gap: number; game: GameState }
/** O que se vai jogar: a sós em Marvão, um capítulo da campanha, ou na sala, num dos oito lugares. */
export interface Choice { seat: number; chapter?: ChapterId; room?: { session: Session; saved?: GameState; gap?: number } }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (cls: string, label: string, svg: string | null, onclick: () => void, note?: string) => {
  const b = el('button', cls), s = el('span', '', label);
  if (svg) { const i = el('i', 'ic'); i.innerHTML = svg; b.append(i); }
  if (note) s.append(el('small', '', note));
  b.append(s); b.onclick = onclick;
  return b;
};

/** O que se vê no mapa da campanha (ui/raia.webp, feito por tools/mapa_raia.py). */
/** O que o quadro do mapa mostra ao alto; a imagem (tools/mapa_raia.py) é mais larga, com o mesmo centro. */
const RAIA_MAP = { lon0: -7.66, lon1: -6.90, lat0: 38.80, lat1: 39.50 };

const NO_ROOM: Record<NoRoom, Key> = { none: 'roomNone', server: 'roomServer', code: 'roomCode', full: 'roomFull' };

/** Partida a que ainda dá para voltar. */
function unfinished(): RoomSave | null {
  try {
    const s = JSON.parse(store.get(ROOM_KEY) ?? 'null') as RoomSave | null;
    if (s && !s.ticket.fin && s.ticket.elapsed + (Date.now() - s.ticket.at) / 1000 < s.ticket.minutes * 60 - 30) return s;
  } catch { /* gravação estragada */ }
  return null;
}

/** Ecrã de abertura: jogar a sós ou entrar na sala. O mundo só se constrói depois, no sítio escolhido. */
export function openTitle(terrain: Promise<Terrain>): Promise<Choice> {
  const cap = chapterOf(params.get('cap') ?? '');
  if (cap) return Promise.resolve({ seat: 0, chapter: cap.id });
  if (['shot', 'novo', 'solo', 'lugar'].some(k => params.has(k))) return Promise.resolve({ seat: Math.max(0, SEATS.findIndex(q => q.id === params.get('lugar'))) });
  const jump = store.get('raia.volta');
  store.remove('raia.volta');
  if (jump === 'solo') return Promise.resolve({ seat: 0 });
  if (jump?.startsWith('cap:') && chapterOf(jump.slice(4))) return Promise.resolve({ seat: 0, chapter: jump.slice(4) as ChapterId });
  return new Promise(resolve => {
    const root = el('div', 'title');
    root.style.backgroundImage = `url(${import.meta.env.BASE_URL}ui/capa.webp)`;
    document.body.append(root);
    document.getElementById('loading')!.hidden = true;
    const go = (c: Choice) => { root.remove(); const l = document.getElementById('loading')!; l.hidden = false; resolve(c); };

    const front = () => {
      const solo = SOLO_KEYS.some(k => store.get(k)), back = unfinished(), box = el('div', 'front');
      const acts = el('div', 'choices');
      if (back) acts.append(button('primary big', t('roomBack'), UI.again, () => connect(back), t('roomLeft', { t: clock(back.ticket.minutes * 60 - back.ticket.elapsed - (Date.now() - back.ticket.at) / 1000) })));
      acts.append(button(back ? 'ghost big' : 'primary big', solo ? t('soloGo') : t('solo'), UI.flag, () => { clearInterval(beat); session?.close(); go({ seat: 0 }); }, t('soloNote')));
      acts.append(button('ghost big', t('campaign'), UI.crown, () => campaign(), t('campaignNote')));
      acts.append(button('ghost big', t('room'), UI.people, () => connect(), t('roomNote')));
      const lang = el('div', 'seg');
      for (const [l, name] of [['pt', 'Português'], ['en', 'English']] as const) lang.append(button(l === getLang() ? 'on' : '', name, null, () => { setLang(l); applyI18n(); front(); }));
      box.append(el('h1', '', 'Raia'), el('p', 'lead', t('tagline')), acts, levelRow(level(), setLevel), lang);
      root.replaceChildren(box);
    };

    let session: Session | null = null, beat = 0, opening: ReturnType<typeof openRoom> | null = null;
    /** Liga-se à sala (só uma vez) e mostra a entrada, ou volta à partida que ficou a meio. */
    const connect = async (back?: RoomSave) => {
      const box = el('div', 'front'), msg = el('p', 'lead', t('roomWait'));
      box.append(el('h2', '', t('room')), msg, button('ghost', t('back'), null, () => { gone = true; front(); }));
      let gone = false;
      root.replaceChildren(box);
      if (!session) {
        const ch = await (opening ??= openRoom(60000));
        if (typeof ch === 'string') { opening = null; if (!gone) { msg.textContent = t(NO_ROOM[ch]); msg.classList.add('bad'); } return; }
        if (!session) { session = new Session(ch, me, store.get(NAME_KEY) ?? '', Date.now, store.get(LAND_KEY) ?? ''); beat = window.setInterval(() => session!.tick(), 250); }
      }
      if (gone) return;
      const s = session;
      if (back) { s.resume(back.ticket); go({ seat: back.ticket.seat, room: { session: s, saved: back.game, gap: back.gap } }); return; }
      s.onStart = () => go({ seat: s.seat, room: { session: s } });
      lobby(s);
    };

    const lobby = (s: Session) => {
      const box = el('div', 'lobby'), map = el('div', 'map'), side = el('div', 'side');
      const name = el('input'); name.type = 'text'; name.maxLength = 16; name.placeholder = t('yourName'); name.value = s.name; name.autocomplete = 'off'; name.setAttribute('aria-label', t('yourName'));
      const land = el('input'); land.type = 'text'; land.maxLength = LAND_MAX; land.value = s.land; land.autocomplete = 'off'; land.setAttribute('aria-label', t('yourLand'));
      const head = el('div', 'head'), count = el('small');
      head.append(el('h2', '', t('room')), count, button('ghost', t('back'), null, () => { s.sit(-1); clearInterval(timer); front(); }));
      const list = el('div', 'seats'), hint = el('p', 'hint'), dur = el('div', 'row'), seg = el('div', 'seg'), start = button('primary big', '…', UI.flag, () => {
        keep(cleanName(name.value) || t('someone'));
        if (s.running) s.enter(); else s.start(minutes);
      });
      let minutes = 45;
      const durs = [30, 45, 60].map(m => { const b = button(m === minutes ? 'on' : '', `${m} min`, null, () => { minutes = m; durs.forEach(q => q.classList.toggle('on', q === b)); }); seg.append(b); return b; });
      dur.append(el('span', '', t('duration')), seg);
      const field = el('label', 'field'); field.append(el('span', '', t('yourName')), name);
      const place = el('label', 'field'); place.append(el('span', '', t('yourLand')), land);
      const keep = (n: string) => { s.rename(n, land.value); store.set(NAME_KEY, s.name); store.set(LAND_KEY, s.land); draw(); };
      name.oninput = land.oninput = () => keep(name.value);
      const rules = el('ul', 'rules'); for (const k of ['rr1', 'rr2', 'rr3', 'rr4'] as Key[]) rules.append(el('li', '', t(k)));
      side.append(head, field, place, list, dur, hint, start);
      box.append(map, side, rules);
      root.replaceChildren(box);

      // Mapa em relevo com os oito lugares; também se escolhe carregando neles.
      const pins = SEATS.map((q, k) => { const b = el('button', 'pin'); b.append(el('i', '', seatLetter(k)), el('span')); b.style.setProperty('--c', q.color); b.onclick = () => pick(k); map.append(b); return b; });
      const rows = SEATS.map((q, k) => { const b = el('button', 'seat'); b.append(el('i', '', seatLetter(k)), el('b'), el('span')); b.style.setProperty('--c', q.color); b.onclick = () => pick(k); list.append(b); return b; });
      let lost = false;
      const pick = (k: number) => { lost = false; if (s.seat === k) s.sit(-1); else s.sit(k); draw(); };
      s.onSeatLost = () => { lost = true; draw(); };
      void terrain.then(T => {
        const pts = [...SEATS, T.lonLatToWorld(-7.4565, 39.417)], pad = 900;
        const x0 = Math.min(...pts.map(p => p.x)) - pad, x1 = Math.max(...pts.map(p => p.x)) + pad, z0 = Math.min(...pts.map(p => p.z)) - pad, z1 = Math.max(...pts.map(p => p.z)) + pad;
        map.style.aspectRatio = `${x1 - x0} / ${z1 - z0}`;
        map.prepend(relief(T, x0, x1, z0, z1));
        const put = (e: HTMLElement, p: { x: number; z: number }) => {
          const x = (100 * (p.x - x0)) / (x1 - x0);
          e.classList.toggle('west', x < 14); e.classList.toggle('east', x > 86); e.style.left = `${x}%`; e.style.top = `${(100 * (z1 - p.z)) / (z1 - z0)}%`;
        };
        pins.forEach((e, k) => put(e, pts[k]));
        const cv = el('span', 'pin town'); cv.append(el('i'), el('span', '', 'Castelo de Vide')); put(cv, pts[8]); map.append(cv);
      });

      let seen = '';
      const draw = () => {
        const who = SEATS.map((_, k) => s.owner(k)), run = s.running, here = [...s.players.values()].filter(p => p.here).length + 1;
        const key = JSON.stringify([who.map(p => p && [p.name, p.land, p.here, p.playing]), s.seat, s.name, s.land, run && [run.minutes, Math.floor(run.elapsed / 5)], here, lost, SEATS.map((_, k) => s.free(k)), s.connected]);
        if (key === seen) return;
        seen = key;
        count.textContent = here > 1 ? t('roomHere', { n: here }) : t('roomAlone');
        SEATS.forEach((_, k) => {
          const mine = s.seat === k, free = mine || s.free(k), p = who[k], text = mine ? s.name || t('you') : p ? p.name : free ? t('seatFree') : t('seatKept');
          for (const b of [pins[k], rows[k]]) { b.classList.toggle('mine', mine); b.classList.toggle('taken', !free); b.disabled = !free; }
          // Os sítios são só letras; quem se senta é que dá o nome à terra.
          const land = mine ? landName(k, s.land) : p ? landName(k, p.land) : '';
          pins[k].lastElementChild!.textContent = land;
          rows[k].children[1].textContent = land || text;
          rows[k].lastElementChild!.textContent = land && text;
        });
        land.placeholder = s.seat >= 0 ? landName(s.seat, '') : t('yourLand');
        dur.classList.toggle('hidden', !!run);
        const ready = s.seat >= 0;
        start.disabled = !ready;
        start.lastElementChild!.textContent = run ? t('roomEnter') : t('roomStart');
        hint.classList.toggle('bad', lost || !s.connected);
        const others = who.filter(p => p?.here).length;
        hint.textContent = !s.connected ? t('roomDrop') : lost ? t('seatLost') : run ? t('roomRunning', { t: clock(run.elapsed), m: run.minutes }) : !ready ? t('seatPick') : others ? t('roomReady', { n: others + 1 }) : t('roomFirst');
      };
      draw();
      const timer = window.setInterval(() => { if (!root.isConnected) clearInterval(timer); else draw(); }, 250);
    };

    /** O mapa da raia com as quatro terras; ao lado, a história da que está escolhida. */
    const campaign = (pick?: ChapterId) => {
      const done = won(), open = (id: ChapterId) => !!store.get(chapterSave(id));
      let at = pick ?? CHAPTERS.find(c => open(c.id) && !done[c.id])?.id ?? CHAPTERS.find(c => !done[c.id])?.id ?? 'marvao';
      const box = el('div', 'lobby campaign'), map = el('div', 'map'), land = el('div', 'land'), side = el('div', 'side'), head = el('div', 'head'), text = el('div', 'chapter');
      map.append(land);
      head.append(el('h2', '', t('campaign')), el('small'), button('ghost', t('back'), null, () => front()));
      map.style.backgroundImage = `url(${import.meta.env.BASE_URL}ui/raia.webp)`;
      const pins = CHAPTERS.map((c, k) => {
        const b = el('button', 'pin chap'), d = CHAPTER_MAPS[c.id].home, i = el('i', '', String(k + 1)), label = el('div');
        label.append(el('span', '', t(`${c.id}.town` as Key)), el('small', '', String(c.year)));
        if (c.id === 'vide' || c.id === 'campomaior') b.classList.add('lab-w');
        if (done[c.id]) { i.innerHTML = UI.check; b.classList.add('won'); }
        b.append(i, label);
        b.style.left = `${(100 * (d.lon - RAIA_MAP.lon0)) / (RAIA_MAP.lon1 - RAIA_MAP.lon0)}%`; b.style.top = `${(100 * (RAIA_MAP.lat1 - d.lat)) / (RAIA_MAP.lat1 - RAIA_MAP.lat0)}%`;
        b.onclick = () => { at = c.id; show(); };
        land.append(b);
        return b;
      });
      const goods = (title: string, s: Partial<Stock>) => {
        const p = el('p', 'hint gift', title);
        for (const [r, n] of Object.entries(s) as [Resource, number][]) { const i = el('i', 'ic'), c = el('b', '', String(n)); i.innerHTML = RES_ICON[r]; c.prepend(i); c.title = t(`r_${r}` as Key); p.append(c); }
        return p;
      };
      const show = () => {
        const c = chapterOf(at)!, k = CHAPTERS.indexOf(c), going = open(at), best = done[at], gift = inherited(at, Object.keys(done));
        pins.forEach((b, i) => b.classList.toggle('mine', i === k));
        const l = (title: string, body: string) => { const p = el('p'); p.append(el('b', '', title), ` ${body}`); return p; };
        const kids: HTMLElement[] = [el('small', 'over', `${t('chapterN', { n: k + 1 })} · ${t(`${at}.town` as Key)}, ${c.year}`), el('h1', '', t(`${at}.title` as Key)), el('p', 'lead', t(`${at}.story` as Key)), l(`${t('chapterWin')}:`, t(`${at}.win` as Key))];
        if (Object.keys(c.legacy).length) kids.push(goods(t('legacyGives'), c.legacy));
        if (Object.keys(gift).length) kids.push(goods(t('legacyHas'), gift));
        text.replaceChildren(...kids);
        const go1 = () => { clearInterval(beat); session?.close(); go({ seat: 0, chapter: at }); };
        const main = button('primary big', going ? t('chapterGo') : t('chapterStart'), UI.flag, go1, best ? t('chapterDone', { m: best, l: t(`lv_${wonLevels()[at] ?? 'normal'}`).toLowerCase() }) : going ? t('chapterOpen') : t('chapterTime', { m: c.minutes }));
        const redo = button('ghost', t('chapterAgain'), UI.again, () => { if (redo.dataset.sure) { store.remove(chapterSave(at)); go1(); } else { redo.dataset.sure = '1'; redo.lastElementChild!.textContent = t('sure'); } });
        const list = el('div', 'steps4');
        CHAPTERS.forEach((q, i) => { const b = button(q.id === at ? 'on' : '', String(i + 1), null, () => { at = q.id; show(); }); b.setAttribute('aria-label', t(`${q.id}.town` as Key)); if (done[q.id]) b.classList.add('won'); list.append(b); });
        side.replaceChildren(head, text, list, levelRow(level(), setLevel), main, ...(going ? [redo] : []));
      };
      show();
      box.append(map, side);
      root.replaceChildren(box);
    };

    // Vindo da própria sala: volta à partida que ficou a meio ou, se já acabou, à escolha de lugar para outra.
    if (jump === 'sala') void connect(unfinished() ?? undefined); else if (jump === 'campanha') campaign(); else front();
  });
}

/** O mapa em relevo sombreado, com as cores da raia: vales verdes, serra em ocre e granito. */
function relief(T: Terrain, x0: number, x1: number, z0: number, z1: number): HTMLCanvasElement {
  const W = 560, H = Math.round((W * (z1 - z0)) / (x1 - x0)), c = el('canvas'), g = c.getContext('2d')!, img = g.createImageData(W, H), top = T.meta.maxH - T.meta.minH;
  c.width = W; c.height = H;
  const stops: [number, number, number, number][] = [[0, 118, 166, 84], [0.3, 158, 186, 92], [0.55, 214, 190, 112], [0.8, 196, 150, 98], [1, 214, 204, 190]], s = ((x1 - x0) / W) * 1.2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / W, z = z1 - ((j + 0.5) * (z1 - z0)) / H, h = T.baseAt(x, z), u = Math.min(1, h / top), k = Math.max(1, stops.findIndex(q => q[0] >= u));
    const a = stops[k - 1], b = stops[k], f = (u - a[0]) / (b[0] - a[0]);
    const shade = Math.max(0.55, Math.min(1.35, 1 + ((T.baseAt(x + s, z - s) - T.baseAt(x - s, z + s)) / s) * 0.42)), o = (j * W + i) * 4;
    for (let q = 0; q < 3; q++) img.data[o + q] = (a[q + 1] + (b[q + 1] - a[q + 1]) * f) * shade;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
