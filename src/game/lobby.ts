import { clock, landName, applyI18n, getLang, setLang, t, type Key } from '../i18n';
import { openRoom, type NoRoom } from '../net/channel';
import { LAND_MAX, Session, cleanName, type Ticket } from '../net/session';
import { Table, type TableSave } from '../net/table';
import { LORDS } from '../sim/brain';
import type { GameState } from '../sim/game';
import { SEATS, seatLetter } from '../sim/seats';
import { CHAPTERS, chapterOf, inherited, type ChapterId } from '../sim/chapters';
import { chapterSave, won } from '../campaign';
import { CHAPTER_MAPS } from '../maps';
import type { Resource, Stock } from '../sim/data';
import { level, setLevel, wonLevels } from '../level';
import { QUICK, QUICK_KEY } from '../sim/quick';
import { store } from '../store';
import type { Terrain } from '../terrain';
import { RES_ICON, UI } from './icons';
import { LAST_KEY, resumes, type Where } from './going';
import { levelRow } from './level-row';
import { LORD_MEDAL } from './medals';
import { Relief } from './relief';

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
/** Ao recarregar a página de propósito, salta-se a abertura: 'solo', 'rapida' e 'cap:<id>' seguem para o jogo, 'sala' e 'mesa' voltam à partida (na sala ou contra o computador), 'campanha' abre a escolha de capítulo. */
export const again = (where: 'solo' | 'rapida' | 'sala' | 'campanha' | 'mesa' | `cap:${ChapterId}` | null) => { if (where) store.set('raia.volta', where); location.reload(); };
export const SOLO_KEYS = ['raia.save.v3', 'raia.save.v2'];
/** `gap`: segundos de partida que esta vila não viveu (entrou a meio ou esteve fora). */
/** Partida contra vilas do computador. */
export const TABLE_KEY = 'raia.mesa.v1';
export interface TableGame { table: TableSave; gap: number; game: GameState }
export interface RoomSave { ticket: Ticket; gap: number; game: GameState }
/** O que se vai jogar: a sós em Marvão, um capítulo da campanha, ou na sala, num dos oito lugares (com `table`, a sala é só deste aparelho). */
export interface Choice { seat: number; chapter?: ChapterId; /** A partida rápida, em Marvão. */ quick?: boolean; room?: { session: Session; table?: Table; saved?: GameState; gap?: number } }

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

/** Partida contra o computador que ficou a meio. */
function pausedTable(): TableGame | null {
  try { const s = JSON.parse(store.get(TABLE_KEY) ?? 'null') as TableGame | null; if (s && !s.table.me.fin) return s; } catch { /* gravação estragada */ }
  return null;
}
/** Os sítios dos rivais: os mais perto do meu, para se verem uns aos outros. */
const nearest = (seat: number) => SEATS.map((q, k) => ({ k, d: Math.hypot(q.x - SEATS[seat].x, q.z - SEATS[seat].z) })).filter(q => q.k !== seat).sort((a, b) => a.d - b.d).map(q => q.k);

/** O que se diz da partida a sós que ficou a meio. */
function soloNote(raw: string): string {
  try { const s = JSON.parse(raw) as GameState; return s.fallen ? t('goFallen') : t('goSolo', { m: Math.max(1, Math.round(s.time / 60)) }); } catch { return t('goNew'); /* gravação estragada: começa de novo */ }
}

/** A partida rápida que ficou a meio; a que já se ganhou não conta. */
function quickNote(): string | null {
  try { const s = JSON.parse(store.get(QUICK_KEY) ?? 'null') as GameState | null; return !s || s.won ? null : s.fallen ? t('goQuickFallen') : t('goQuick', { m: Math.max(1, Math.round(s.time / 60)) }); } catch { return null; /* gravação estragada */ }
}

/** Está no menu de abertura, sem sala nem partida: fechar e abrir outra vez não estraga nada a ninguém. */
export const idle = () => !!document.querySelector('.title.idle');

/** Ecrã de abertura: jogar a sós ou entrar na sala. O mundo só se constrói depois, no sítio escolhido. */
export function openTitle(terrain: Promise<Terrain>): Promise<Choice> {
  const cap = chapterOf(params.get('cap') ?? '');
  if (cap) return Promise.resolve({ seat: 0, chapter: cap.id });
  if (params.has('rapida')) return Promise.resolve({ seat: 0, quick: true });
  if (['shot', 'novo', 'solo', 'lugar'].some(k => params.has(k))) return Promise.resolve({ seat: Math.max(0, SEATS.findIndex(q => q.id === params.get('lugar'))) });
  const jump = store.get('raia.volta');
  store.remove('raia.volta');
  if (jump === 'solo') return Promise.resolve({ seat: 0 });
  if (jump === 'rapida') return Promise.resolve({ seat: 0, quick: true });
  if (jump?.startsWith('cap:') && chapterOf(jump.slice(4))) return Promise.resolve({ seat: 0, chapter: jump.slice(4) as ChapterId });
  return new Promise(resolve => {
    const root = el('div', 'title');
    root.style.backgroundImage = `url(${import.meta.env.BASE_URL}ui/capa.webp)`;
    document.body.append(root);
    document.getElementById('loading')!.hidden = true;
    const go = (c: Choice) => { root.remove(); const l = document.getElementById('loading')!; l.hidden = false; resolve(c); };

    /** As partidas que ficaram a meio, e como se volta a cada uma. */
    const open = () => {
      const list = new Map<Where, { note: string; go(): void }>(), room = unfinished(), table = pausedTable(), solo = SOLO_KEYS.map(k => store.get(k)).find(Boolean), done = won();
      if (room) list.set('sala', { note: t('goRoom', { t: clock(room.ticket.minutes * 60 - room.ticket.elapsed - (Date.now() - room.ticket.at) / 1000) }), go: () => void connect(room) });
      if (solo) list.set('solo', { note: soloNote(solo), go: () => alone() });
      const fast = quickNote(); if (fast) list.set('rapida', { note: fast, go: () => quick() });
      if (table) list.set('mesa', { note: t('goMesa', { t: clock(table.table.me.minutes * 60 - table.table.me.elapsed) }), go: () => sit(table) });
      for (const c of CHAPTERS) if (!done[c.id] && store.get(chapterSave(c.id))) list.set(`cap:${c.id}`, { note: t('goChapter', { town: t(`${c.id}.town` as Key), y: c.year }), go: () => alone(c.id) });
      return list;
    };
    const alone = (chapter?: ChapterId) => { clearInterval(beat); session?.close(); go({ seat: 0, chapter }); };

    const quick = (fresh = false) => { if (fresh) for (const k of [QUICK_KEY, `${QUICK_KEY}.antes`]) store.remove(k); go({ seat: 0, quick: true }); };

    /** A entrada: um só botão, que continua a partida ou começa uma. O resto está em "Mais". */
    const front = () => {
      const games = open(), at = resumes([...games.keys()], store.get(LAST_KEY)), game = at && games.get(at)!, box = el('div', 'front'), acts = el('div', 'choices');
      const play = button('primary big play', t('play'), UI.play, game ? game.go : () => alone(), game ? game.note : t('goNew'));
      acts.append(play, button('ghost more', t('more'), null, () => more()));
      box.append(el('h1', '', 'Raia'), el('p', 'lead', t('tagline')), acts);
      root.replaceChildren(box); root.classList.add('idle');
    };

    /** As outras maneiras de jogar, a dificuldade e a língua. */
    const more = () => {
      const games = open(), at = resumes([...games.keys()], store.get(LAST_KEY)), solo = games.get('solo'), box = el('div', 'front rest'), acts = el('div', 'choices'), head = el('div', 'head'), opts = el('div', 'opts');
      head.append(el('h2', '', t('more')), button('ghost', t('back'), null, () => front()));
      if (at === 'solo') {
        const fresh = button('ghost big', t('newSolo'), UI.flag, () => { if (fresh.dataset.sure) { for (const k of [...SOLO_KEYS, `${SOLO_KEYS[0]}.antes`]) store.remove(k); alone(); } else { fresh.dataset.sure = '1'; fresh.classList.add('armed'); fresh.querySelector('small')!.textContent = t('sure'); } }, t('newSoloNote'));
        acts.append(fresh);
      } else if (at) acts.append(button('ghost big', t('solo'), UI.flag, () => alone(), solo ? solo.note : t('goNew')));
      const half = games.get('rapida'), note = t('quickNote', { a: QUICK.minutes[0], b: QUICK.minutes[1] });
      if (half && at !== 'rapida') acts.append(button('ghost big', t('quick'), UI.play, () => quick(), half.note));
      else if (half) {
        const fresh = button('ghost big', t('newQuick'), UI.play, () => { if (fresh.dataset.sure) quick(true); else { fresh.dataset.sure = '1'; fresh.classList.add('armed'); fresh.querySelector('small')!.textContent = t('sure'); } }, t('newSoloNote'));
        acts.append(fresh);
      } else acts.append(button('ghost big', t('quick'), UI.play, () => quick(true), note));
      acts.append(button('ghost big', t('campaign'), UI.crown, () => campaign(), t('campaignNote')));
      acts.append(button('ghost big', t('mesa'), UI.swords, () => mesa(), t('mesaNote')));
      acts.append(button('ghost big', t('room'), UI.people, () => connect(), t('roomNote')));
      const lang = el('div', 'row'), seg = el('div', 'seg');
      for (const [l, name] of [['pt', 'Português'], ['en', 'English']] as const) seg.append(button(l === getLang() ? 'on' : '', name, null, () => { setLang(l); applyI18n(); more(); }));
      lang.append(el('span', '', t('language')), seg);
      opts.append(levelRow(level(), setLevel), lang);
      box.append(head, acts, opts);
      root.replaceChildren(box); root.classList.add('idle');
    };

    let session: Session | null = null, beat = 0, opening: ReturnType<typeof openRoom> | null = null;
    /** Liga-se à sala (só uma vez) e mostra a entrada, ou volta à partida que ficou a meio. */
    const connect = async (back?: RoomSave) => {
      const box = el('div', 'front'), msg = el('p', 'lead', t('roomWait'));
      box.append(el('h2', '', t('room')), msg, button('ghost', t('back'), null, () => { gone = true; more(); }));
      let gone = false;
      root.replaceChildren(box); root.classList.remove('idle');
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

    /** Pinta o mapa em relevo e espeta nele os oito lugares e Castelo de Vide. */
    const pinMap = (map: HTMLElement, pins: HTMLElement[]) => {
      void terrain.then(T => {
        const pts = [...SEATS, T.lonLatToWorld(-7.4565, 39.417)], pad = 900;
        const x0 = Math.min(...pts.map(p => p.x)) - pad, x1 = Math.max(...pts.map(p => p.x)) + pad, z0 = Math.min(...pts.map(p => p.z)) - pad, z1 = Math.max(...pts.map(p => p.z)) + pad;
        map.style.aspectRatio = `${x1 - x0} / ${z1 - z0}`;
        map.prepend(new Relief(T, x0, x1, z0, z1, 560).paint().canvas);
        const put = (e: HTMLElement, p: { x: number; z: number }) => {
          const x = (100 * (p.x - x0)) / (x1 - x0);
          e.classList.toggle('west', x < 14); e.classList.toggle('east', x > 86); e.style.left = `${x}%`; e.style.top = `${(100 * (z1 - p.z)) / (z1 - z0)}%`;
        };
        pins.forEach((e, k) => put(e, pts[k]));
        const cv = el('span', 'pin town'); cv.append(el('i'), el('span', '', 'Castelo de Vide')); put(cv, pts[8]); map.append(cv);
      });
    };

    const lobby = (s: Session) => {
      const box = el('div', 'lobby'), map = el('div', 'map'), side = el('div', 'side');
      const name = el('input'); name.type = 'text'; name.maxLength = 16; name.placeholder = t('yourName'); name.value = s.name; name.autocomplete = 'off'; name.setAttribute('aria-label', t('yourName'));
      const land = el('input'); land.type = 'text'; land.maxLength = LAND_MAX; land.value = s.land; land.autocomplete = 'off'; land.setAttribute('aria-label', t('yourLand'));
      const head = el('div', 'head'), count = el('small');
      head.append(el('h2', '', t('room')), count, button('ghost', t('back'), null, () => { s.sit(-1); clearInterval(timer); more(); }));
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
      pinMap(map, pins);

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

    const sit = (s: TableGame) => { const table = new Table(s.table.setup, s.table); go({ seat: s.table.setup.seat, room: { session: table.session, table, saved: s.game, gap: s.gap } }); };
    /** Contra o computador: o meu sítio, os rivais, o tempo e a dificuldade. */
    const mesa = () => {
      const old = pausedTable(), last = JSON.parse(store.get('raia.mesa.gosto') ?? 'null') as { seat: number; minutes: number; foes: string[] } | null;
      let seat = SEATS[last?.seat ?? 0] ? last?.seat ?? 0 : 0, minutes = last?.minutes ?? 45;
      const foes = new Set((last?.foes ?? ['urraca', 'gil', 'briolanja']).filter(id => LORDS.some(l => l.id === id)));
      const box = el('div', 'lobby mesa'), map = el('div', 'map'), side = el('div', 'side'), head = el('div', 'head'), hint = el('p', 'hint'), seg = el('div', 'seg'), dur = el('div', 'row'), list = el('div', 'lords');
      head.append(el('h2', '', t('mesa')), el('small'), button('ghost', t('back'), null, () => more()));
      const mine = LORDS.map(l => {
        const b = el('button', 'lord'), face = el('i', 'ic'), text = el('span');
        face.innerHTML = LORD_MEDAL[l.id]; text.append(el('b', '', t(`ld_${l.id}` as Key)), el('small', '', t(`lx_${l.id}` as Key))); b.append(face, text);
        b.onclick = () => { if (!foes.delete(l.id)) foes.add(l.id); draw(); };
        list.append(b);
        return b;
      });
      const durs = [30, 45, 60].map(m => { const b = button('', `${m} min`, null, () => { minutes = m; draw(); }); seg.append(b); return b; });
      dur.append(el('span', '', t('duration')), seg);
      const pins = SEATS.map((q, k) => { const b = el('button', 'pin'); b.append(el('i', '', seatLetter(k)), el('span')); b.style.setProperty('--c', q.color); b.onclick = () => { seat = k; draw(); }; map.append(b); return b; });
      pinMap(map, pins);
      const start = button('primary big', t('mesaGo'), UI.flag, () => {
        if (old && !start.dataset.sure) { start.dataset.sure = '1'; start.lastElementChild!.textContent = t('sure'); hint.textContent = t('mesaLeft'); hint.classList.add('bad'); return; }
        const near = nearest(seat), names = LORDS.filter(l => foes.has(l.id));
        store.remove(TABLE_KEY); store.set('raia.mesa.gosto', JSON.stringify({ seat, minutes, foes: [...foes] }));
        const table = new Table({ seat, name: store.get(NAME_KEY) || t('someone'), land: store.get(LAND_KEY) ?? '', minutes, level: level(), foes: names.map((l, k) => ({ lord: l.id, seat: near[k], name: t(`ld_${l.id}` as Key) })) });
        go({ seat, room: { session: table.session, table } });
      });
      const resume = old && button('primary big', t('mesaBack'), UI.again, () => sit(old), t('roomLeft', { t: clock(old.table.me.minutes * 60 - old.table.me.elapsed) }));
      if (old) start.classList.replace('primary', 'ghost');
      const rules = el('div', 'rules'), diff = levelRow(level(), v => { setLevel(v); draw(); });
      rules.append(el('h3', '', t('mesaWho')), list);
      const how = el('ul', 'hows'); for (const k of ['rr1', 'rr2', 'rr3', 'rr4'] as Key[]) how.append(el('li', '', t(k)));
      const top = el('div', 'top2'); top.append(head, ...(resume ? [resume] : []));
      side.append(hint, dur, diff, start, how);
      box.append(top, map, side, rules);
      root.replaceChildren(box);
      const draw = () => {
        const near = nearest(seat), names = LORDS.filter(l => foes.has(l.id));
        LORDS.forEach((l, k) => { const at = names.indexOf(l), on = at >= 0; mine[k].classList.toggle('on', on); mine[k].setAttribute('aria-pressed', String(on)); mine[k].style.setProperty('--c', on ? SEATS[near[at]].color : 'transparent'); });
        SEATS.forEach((_, k) => {
          const at = near.indexOf(k), who = k === seat ? null : names[at];
          pins[k].classList.toggle('mine', k === seat); pins[k].classList.toggle('taken', !!who);
          pins[k].lastElementChild!.textContent = k === seat ? store.get(NAME_KEY) || t('you') : who ? t(`ld_${who.id}` as Key) : '';
        });
        durs.forEach((b, k) => b.classList.toggle('on', [30, 45, 60][k] === minutes));
        diff.querySelector('small')!.textContent = t(`mh_${level()}`);
        start.disabled = !foes.size; hint.classList.toggle('bad', !foes.size); hint.textContent = t(foes.size ? 'mesaPick' : 'mesaNone');
      };
      draw();
    };

    /** O mapa da raia com as quatro terras; ao lado, a história da que está escolhida. */
    const campaign = (pick?: ChapterId) => {
      const done = won(), open = (id: ChapterId) => !!store.get(chapterSave(id));
      let at = pick ?? CHAPTERS.find(c => open(c.id) && !done[c.id])?.id ?? CHAPTERS.find(c => !done[c.id])?.id ?? 'marvao';
      const box = el('div', 'lobby campaign'), map = el('div', 'map'), land = el('div', 'land'), side = el('div', 'side'), head = el('div', 'head'), text = el('div', 'chapter');
      map.append(land);
      head.append(el('h2', '', t('campaign')), el('small'), button('ghost', t('back'), null, () => more()));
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
        const go1 = () => alone(at);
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
    const seated = jump === 'mesa' ? pausedTable() : null;
    if (seated) sit(seated); else if (jump === 'mesa') mesa(); else if (jump === 'sala') void connect(unfinished() ?? undefined); else if (jump === 'campanha') campaign(); else front();
  });
}
