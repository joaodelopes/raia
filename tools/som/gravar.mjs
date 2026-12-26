// Uso (com `npx vite --port 5199` a correr): node tools/som/gravar.mjs 5199 PASTA [filtro] [parte/partes]. Toca o Sound verdadeiro fora do tempo real e grava WAV. Precisa do Playwright; mede-se com medir.py.
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [port, out, only, part = '0/1'] = process.argv.slice(2), [mine, parts] = part.split('/').map(Number); let turn = 0; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', e => console.log('ERRO', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text()));
await p.route('**/vazio.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
await p.goto(`http://localhost:${port}/vazio.html`);
await p.evaluate(async () => {
  const S = await import('/src/audio/sound.ts'), C = await import('/src/game/soundscape.ts'), D = await import('/src/daylight.ts'), M = await import('/src/audio/samples.ts');
  const realTO = window.setTimeout.bind(window);
  window.names = Object.keys(M.SAMPLES);
  window.render = async (sec, vol, scene) => {
    let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    localStorage.clear(); window.setTimeout = realTO;
    const off = new OfflineAudioContext(2, sec * 48000, 48000), go = off.resume.bind(off);
    off.resume = async () => {}; off.suspendAt = off.suspend.bind(off); Object.defineProperty(off, 'state', { get: () => 'running' });
    window.AudioContext = function () { return off; };
    const make = S.Sound.prototype.bake; if (window.baked) S.Sound.prototype.bake = () => {}; const s = new S.Sound(); S.Sound.prototype.bake = make; Object.assign(s.volume, vol);
    if (window.baked) { s.buffers = window.baked; s.whole = true; } while (!s.whole) await new Promise(r => realTO(r, 30));
    window.baked = s.buffers;
    window.setTimeout = (f, ms, ...a) => ms > 900 ? 0 : realTO(f, ms, ...a);
    s.start();
    const cam = { target: { x: 0, z: 0 }, radius: scene.radius ?? 150, alpha: 0 }, any = l => l[Math.floor(Math.random() * l.length)];
    const near = { near: () => any(scene.beasts ? [{ kind: 'ovelha', x: 20, z: 10 }, { kind: 'porco', x: -15, z: 5 }, { kind: 'galinha', x: 8, z: -12 }, { kind: 'cao', x: 3, z: 9 }] : [undefined]) };
    const view = { caravans: { lead: () => ({ x: 0, z: 0 }) }, troops: {}, cannons: {} };
    const game = { hall: { x: 10, z: 10 }, season: { index: scene.season ?? 0 }, grid: { center: (x, z) => ({ x, z }) }, walls: { waiting: true }, havoc: { get safe() { return scene.flee && T < scene.flee ? 0 : 1; } }, war: { foes: [], arrives: null },
      s: { time: scene.hour ?? 40, buildings: (scene.types ?? []).map((type, i) => ({ id: i, type, built: type === 'casa' ? 0.5 : 1, working: true, x: 12 * (i % 5) - 24, z: 14 * Math.floor(i / 5) - 14 })), stock: { moeda: 0 }, raids: [], wallQueue: [], trade: { trips: [] }, bell: undefined } };
    D.showHour(game.s.time); let T = 0;
    const sc = new C.Soundscape(s, game, view, near, cam);
    const dt = 0.05, clocks = {};
    const every = (k, per, f) => { clocks[k] = clocks[k] ?? Math.random() * per; if ((clocks[k] -= dt) < 0) { clocks[k] += per; f(); } };
    const tick = () => {
      T = off.currentTime;
      if (scene.marching) game.war.foes = [{ x: 60, z: 0, fight: T > scene.marching, siege: undefined }];
      if (scene.marching) game.war.arrives = Math.max(0, scene.marching - T);
      if (scene.fight) { game.s.raids = [{ fight: true, x: 15, z: 5 }]; }
      if (scene.flee) game.s.bell = T;
      if (scene.map !== false) sc.sync(dt, dt);
      for (const [k, per, x, z] of scene.strikes ?? []) every(k + x, per, () => view.onStrike(k, x, z));
      if (scene.fight) { every('sw', 0.45, () => view.troops.onHit(any([5, 15, 25]), 5, 'sword')); every('ar', 0.7, () => view.troops.onHit(10, 5, 'arrow')); every('fa', 2.5, () => view.troops.onHit(15, 5, 'fall')); if (scene.guns) { every('ca', 4, () => view.cannons.onShot(20, 0, 'canhao')); every('mo', 0.5, () => view.cannons.onShot(15, 5, 'mosquete')); } }
      for (const e of scene.at ?? []) if (!e.done && T >= e.t) { e.done = true; if (e.kind) sc.event({ kind: e.kind, ...e.more }); if (e.cue) s.cue(e.cue); if (e.play) { s.last.set(e.play, -99); s.play(e.play); } if (e.begin) s.begin(e.begin); if (e.feast) sc.feast(); }
      if (scene.map === false) { const q = s.playing; if (q) { s.war = !!scene.war; s.sync(dt, { x: 0, z: 0, radius: 9999, rx: 1, rz: 0 }, q.name === 'battle'); s.windGain.gain.cancelScheduledValues(0); s.windGain.gain.value = 0; } }
    };
    for (let t = 0.02; t < sec - 0.1; t += dt) off.suspendAt(t).then(() => { try { tick(); } catch (e) { console.error(e.stack); } go(); });
    const buf = await off.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1), i16 = new Int16Array(L.length * 2); let clip = 0;
    for (let i = 0; i < L.length; i++) { for (const [c, k] of [[L, 0], [R, 1]]) { if (Math.abs(c[i]) > 1) clip++; i16[2 * i + k] = Math.max(-1, Math.min(1, c[i])) * 32767; } }
    let str = ''; const u = new Uint8Array(i16.buffer); for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768));
    return { b64: btoa(str), clip, count: s.count };
  };
});
const V = { fx: 0.8, music: 0.55 }, FX = { fx: 0.8, music: 0 }, MU = { fx: 0, music: 0.55 };
const vila = ['casa', 'camara', 'igreja', 'quinta', 'moinho', 'mercado', 'pedreira', 'lenhador', 'corticeiro', 'casa'];
const strikes = [['lascas', 1.1, -20, 10], ['cortica', 1.6, 20, 12], ['pedra', 1.1, 5, -20], ['terra', 1.4, 25, -5], ['faiscas', 0.63, -10, -15]];
const J = {};
for (const [n, sec] of [['morning', 109], ['dusk', 66], ['fair', 126], ['song', 104], ['battle', 30]]) J['peca-' + n] = [sec, { fx: 0, music: 0.55 }, { map: false, war: n === 'battle', at: [{ t: 0.1, begin: n }] }];
for (const n of ['built', 'goal', 'victory', 'lost', 'alarm']) J['toque-' + n] = [6, { fx: 0.8, music: 0.55 }, { map: false, at: [{ t: 0.3, cue: n }] }];
for (const n of await p.evaluate(() => window.names.filter(n => !/\d\d$/.test(n) && n !== 'vento'))) J['som-' + n] = [4, FX, { map: false, at: [{ t: 0.3, play: n, }], galo: 1 }];
for (const [n, r] of [['perto', 60], ['normal', 150], ['longe', 450]]) { J['vila-' + n] = [60, FX, { radius: r, types: vila, strikes, beasts: true }]; J['vila-musica-' + n] = [60, V, { radius: r, types: vila, strikes, beasts: true }]; }
J['vila-noite'] = [60, FX, { radius: 100, types: vila, beasts: true, hour: 255 }];
J['vila-inverno'] = [60, FX, { radius: 100, types: vila, beasts: true, season: 3 }];
J['alarme'] = [40, V, { radius: 150, types: vila, flee: 14, marching: 30, at: [{ t: 1, kind: 'raidIncoming' }] }];
J['luta'] = [40, V, { radius: 100, types: vila, fight: true, at: [{ t: 8, kind: 'raidFight' }, { t: 30, kind: 'raidRepelled' }] }];
J['luta-canhoes'] = [40, V, { radius: 100, types: vila, fight: true, guns: true, at: [{ t: 8, kind: 'raidFight' }, { t: 25, kind: 'breach' }, { t: 30, kind: 'raidRepelled' }] }];
J['festa'] = [14, V, { radius: 100, types: vila, at: [{ t: 1, feast: 1 }, { t: 1, kind: 'victory' }] }];
const cont = {};
for (const [n, a] of Object.entries(J)) { if (only && !new RegExp(only).test(n)) continue; if (turn++ % parts !== mine) continue; const r = await p.evaluate(a => window.render(...a), a), d = Buffer.from(r.b64, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  fs.writeFileSync(`${out}/${n}.wav`, Buffer.concat([h, d])); if (r.clip) console.log(n, 'CORTES', r.clip); if (a[0] >= 40) cont[n] = r.count; }
fs.writeFileSync(out + `/contagens${mine}.json`, JSON.stringify(cont)); await b.close();
