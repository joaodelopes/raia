import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket as Socket } from 'ws';
import { LIMITS, REFUSED, Sala, type Line } from '../server/sala';
import { socketRoom } from '../src/net/socket';
import type { Channel } from '../src/net/channel';

/** Uma ligação a fingir: guarda o que recebe. */
function line() {
  const got: any[] = [], l: Line & { got: any[]; code: number } = { got, code: 0, send: t => got.push(JSON.parse(t)), close: c => (l.code ||= c) };
  return l;
}
const hello = (n: number, more = {}) => JSON.stringify({ ola: `pessoa000${n}`, ...more });

describe('sala do servidor', () => {
  it('passa o estado de cada um aos outros e mostra tudo a quem chega', () => {
    const S = new Sala(), a = line(), b = line(), A = S.connect(a), B = S.connect(b);
    A.receive(hello(1, { s: { n: 'Ana', x: 1 } }));
    B.receive(hello(2));
    expect(b.got[0].todos).toEqual([[a.got[0].eu, { n: 'Ana', x: 1 }]]);
    A.receive('{"s":{"x":null,"y":2}}');
    expect(b.got[1]).toEqual({ p: a.got[0].eu, s: { x: null, y: 2 } });
    const c = line(); S.connect(c).receive(hello(3));
    expect(Object.fromEntries(c.got[0].todos)[a.got[0].eu]).toEqual({ n: 'Ana', y: 2 });
    A.closed(true);
    expect(b.got.at(-1)).toEqual({ f: a.got[0].eu });
    expect(S.online).toBe(2);
  });

  it('espera por quem perdeu a rede e devolve-lhe o lugar', () => {
    let now = 0;
    const S = new Sala({ now: () => now }), a = line(), b = line(), A = S.connect(a);
    A.receive(hello(1)); S.connect(b).receive(hello(2));
    const n = b.got.length;
    A.closed(false); now += 3000; S.sweep();
    const again = line(), A2 = S.connect(again); A2.receive(hello(1));
    expect(again.got[0].eu).toBe(a.got[0].eu);
    expect(b.got.length).toBe(n);
    A2.closed(false); now += LIMITS.grace + 1; S.sweep();
    expect(b.got.at(-1)).toEqual({ f: a.got[0].eu });
  });

  it('recusa código errado, sala cheia, lixo e quem fala demais', () => {
    let now = 0;
    const S = new Sala({ code: 'marvao', max: 1, now: () => now }), say = (text: string) => { const l = line(), C = S.connect(l); C.receive(text); return { l, C }; };
    expect(say(hello(1)).l.code).toBe(REFUSED.code);
    expect(say('olá').l.code).toBe(1007);
    expect(say('{"ola":"X"}').l.code).toBe(1007);
    const { l, C } = say(hello(1, { codigo: 'marvao' }));
    expect(l.code).toBe(0);
    expect(say(hello(2, { codigo: 'marvao' })).l.code).toBe(REFUSED.full);
    for (let k = 0; k < 200; k++) { now += 100; C.receive('{"s":{"x":1}}'); }
    expect(l.code).toBe(0);
    for (let k = 0; k < 200; k++) C.receive('{"s":{"x":1}}');
    expect(l.code).toBe(1008);
  });

  it('um estado grande demais não passa', () => {
    const S = new Sala(), a = line(), b = line(), A = S.connect(a);
    A.receive(hello(1, { s: { x: 1 } })); S.connect(b).receive(hello(2));
    A.receive(JSON.stringify({ s: { t: 'x'.repeat(LIMITS.state) } }));
    expect(b.got.length).toBe(1);
  });
});

describe('ligação da página ao servidor', () => {
  let sala: Sala, wss: WebSocketServer, url = '';
  const lines = new Set<Socket>(), open: Channel[] = [];
  const serve = (port = 0) => new Promise<void>(ok => {
    sala = new Sala({ code: 'marvao' });
    wss = new WebSocketServer({ port }, () => { url = `ws://localhost:${(wss.address() as AddressInfo).port}`; ok(); });
    wss.on('connection', ws => {
      lines.add(ws);
      const c = sala.connect({ send: t => ws.send(t), close: (code, why) => ws.close(code, why) });
      ws.on('message', d => c.receive(String(d)));
      ws.on('close', code => { lines.delete(ws); c.closed(code === 1000 || code === 1001); });
    });
  });
  const until = async (ok: () => boolean) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > 4000) throw new Error('nunca aconteceu'); await new Promise(r => setTimeout(r, 10)); } };
  const enter = async () => { const c = await socketRoom(url, 'marvao', 3000) as Channel; expect(typeof c).toBe('object'); open.push(c); return c; };
  const other = (c: Channel) => c.peers().filter(p => !p.me).map(p => p.data);
  beforeEach(() => serve());
  afterEach(() => { for (const c of open.splice(0)) c.close(); for (const ws of lines) ws.terminate(); wss.close(); });

  it('dois jogadores veem-se, mudam e saem', async () => {
    const a = await enter(), b = await enter();
    a.set({ n: 'Ana', x: 1 }); b.set({ n: 'Rui' });
    await until(() => other(b)[0]?.x === 1 && other(a)[0]?.n === 'Rui');
    a.set({ x: null });
    await until(() => !('x' in other(b)[0]));
    a.close();
    await until(() => !other(b).length);
  });

  it('volta sozinho depois de perder a rede, com o que mudou entretanto', async () => {
    const a = await enter(), b = await enter();
    a.set({ x: 1 }); await until(() => other(b)[0]?.x === 1);
    for (const ws of lines) ws.terminate();
    await until(() => !a.connected() && !b.connected());
    expect(other(b)).toHaveLength(1); // por uns segundos ainda se vê quem lá estava
    a.set({ x: 2 });
    await until(() => a.connected() && b.connected() && other(b)[0]?.x === 2);
    expect(other(b)).toHaveLength(1);
  });

  it('o servidor reinicia sem estragar a sala', async () => {
    const a = await enter(), b = await enter(), port = (wss.address() as AddressInfo).port;
    a.set({ x: 1 }); b.set({ y: 1 }); await until(() => other(b)[0]?.x === 1);
    for (const ws of lines) ws.close(1012);
    await new Promise<void>(ok => wss.close(() => ok()));
    await serve(port);
    await until(() => a.connected() && b.connected() && other(b)[0]?.x === 1 && other(a)[0]?.y === 1);
  });

  it('diz porque não deixou entrar', async () => {
    expect(await socketRoom(url, null, 3000)).toBe('code');
    expect(await socketRoom('ws://localhost:1', null, 300)).toBe('server');
  });
});
