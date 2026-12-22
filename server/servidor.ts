import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { Sala } from './sala.ts';

/*
 * Servidor do Raia: entrega os ficheiros do jogo (dist/) e junta os jogadores na sala, em /sala.
 *   PORT         porta (8080)
 *   RAIA_CODIGO  se existir, só entra na sala quem abrir o jogo com ?codigo=…
 */
const PORT = Number(process.env.PORT) || 8080, CODE = process.env.RAIA_CODIGO?.trim() || undefined;
const DIST = join(import.meta.dirname, '..', 'dist');
if (!existsSync(join(DIST, 'index.html'))) { console.error('Falta a pasta dist/. Corre primeiro: npm run build'); process.exit(1); }

// ---------- Ficheiros do jogo ----------

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
};
/** O que vale a pena comprimir (as imagens já vêm comprimidas). */
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.bin', '.f32']);
interface File { type: string; etag: string; cache: string; body: Buffer; br?: Buffer; gzip?: Buffer }

// Fica tudo em memória (uns 45 MB): só se entrega o que está nesta lista, por isso não há caminhos para fora de dist/.
const files = new Map<string, File>();
for (const f of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const path = join(f.parentPath, f.name), url = '/' + relative(DIST, path).replace(/\\/g, '/'), body = readFileSync(path);
  files.set(url, {
    type: TYPES[extname(f.name)] ?? 'application/octet-stream', body, etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`,
    // Os de assets/ levam a versão no nome; os outros confirmam-se sempre, mas só voltam a descer se mudaram.
    cache: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  });
}
files.set('/', files.get('/index.html')!);

/** Comprime em segundo plano, um a um; enquanto não acaba, os ficheiros seguem inteiros. */
async function squeeze() {
  const br = promisify(brotliCompress), gz = promisify(gzip);
  for (const [url, f] of files) {
    if (f.br || !SQUEEZE.has(extname(url)) || f.body.length < 1000) continue;
    f.gzip = await gz(f.body);
    f.br = await br(f.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
  }
}
void squeeze();

const http = createServer((req, res) => {
  let path = '';
  try { path = decodeURIComponent((req.url ?? '/').split('?')[0]); } catch { /* endereço estragado: não existe */ }
  const f = files.get(path);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não existe.'); return; }
  const takes = String(req.headers['accept-encoding'] ?? ''), kind = f.br && /\bbr\b/.test(takes) ? 'br' : f.gzip && /\bgzip\b/.test(takes) ? 'gzip' : null;
  const body = kind ? f[kind]! : f.body, head: Record<string, string | number> = { ETag: f.etag, 'Cache-Control': f.cache, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff' };
  // Um intermediário pode marcar a etiqueta como fraca (W/) ao mexer na compressão: o conteúdo é o mesmo.
  if (String(req.headers['if-none-match'] ?? '').split(/\s*,\s*/).some(e => e.replace(/^W\//, '') === f.etag)) { res.writeHead(304, head).end(); return; }
  if (kind) head['Content-Encoding'] = kind;
  res.writeHead(200, { ...head, 'Content-Type': f.type, 'Content-Length': body.length }).end(req.method === 'HEAD' ? undefined : body);
});

// ---------- Sala ----------

const sala = new Sala({ code: CODE }), wss = new WebSocketServer({ server: http, path: '/sala', maxPayload: 16 * 1024, perMessageDeflate: false });
/** Quem ainda respondeu desde a última pergunta. */
const alive = new WeakSet<WebSocket>();
const count = () => console.log(`${new Date().toISOString().slice(11, 19)}  na sala: ${sala.online}`);

wss.on('connection', ws => {
  const me = sala.connect({
    // Quem não consegue acompanhar é cortado; ao voltar recebe o estado de todos de uma vez.
    send: text => { if (ws.bufferedAmount > 512 * 1024) ws.terminate(); else ws.send(text); },
    close: (code, why) => ws.close(code, why)
  });
  const mute = setTimeout(() => ws.close(1008, 'sem ola'), 10_000);
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));
  ws.on('message', (data, binary) => { clearTimeout(mute); const n = sala.online; if (binary) ws.close(1003); else me.receive(String(data)); if (sala.online !== n) count(); });
  ws.on('close', code => { clearTimeout(mute); const n = sala.online; me.closed(code === 1000 || code === 1001); if (sala.online !== n) count(); });
  ws.on('error', () => ws.terminate());
});

// De 5 em 5 segundos: corta ligações mortas e dá sinal de vida, para a página perceber depressa que perdeu a rede.
let beat = 0;
setInterval(() => {
  sala.sweep();
  beat++;
  for (const ws of wss.clients) {
    if (beat % 3 === 0) { if (!alive.delete(ws)) { ws.terminate(); continue; } ws.ping(); }
    if (ws.readyState === ws.OPEN) ws.send('{}');
  }
}, 5000);

http.listen(PORT, () => {
  const q = CODE ? `/?codigo=${encodeURIComponent(CODE)}` : '/';
  const near = Object.values(networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => `http://${a!.address}:${PORT}${q}`);
  console.log([`Raia pronto em http://localhost:${PORT}${q}`, ...near.map(u => `  na mesma rede: ${u}`)].join('\n'));
});
// Parar já quando o alojamento pede: os jogadores ligam-se sozinhos à versão seguinte.
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { for (const ws of wss.clients) ws.close(1012, 'reinicio'); http.close(); setTimeout(() => process.exit(0), 300); });
