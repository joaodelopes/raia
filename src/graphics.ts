import { Engine, type EngineOptions } from '@babylonjs/core';
import { t } from './i18n';

/** O navegador não deu ao jogo o que ele precisa para desenhar em 3D, nem à quarta. */
export class NoGraphics extends Error {}

/** Esperas entre tentativas, em ms: a memória dos separadores que se fecharam ou adormeceram demora um pouco a voltar. */
const WAITS = [0, 600, 1500, 3000];
/** Num telemóvel, um jogo escondido há mais do que isto larga a memória dos gráficos. */
const IDLE = 5 * 60_000;

/** Os separadores do jogo falam uns com os outros: quem abre pede aos escondidos que larguem o ecrã. */
const line = (() => { try { return new BroadcastChannel('raia-ecra'); } catch { return null; } })();

/** Abre o 3D (`smooth`: com as arestas alisadas pela própria placa). Os navegadores têm poucos lugares para isto; se não houver nenhum, pede-o aos outros separadores e insiste. */
export async function openEngine(canvas: HTMLCanvasElement, options: EngineOptions, smooth = false): Promise<Engine> {
  line?.postMessage('lugar');
  let why: unknown;
  for (const [n, ms] of WAITS.entries()) {
    if (ms) await new Promise(ok => setTimeout(ok, ms));
    try { return new Engine(canvas, smooth && n < 2, n < 2 ? options : { ...options, powerPreference: 'default' }, true); } catch (e) { why = e; }
  }
  throw new NoGraphics('WebGL', { cause: why });
}

/**
 * Adormece o jogo quando ninguém o vê e outro separador dele abre (ou, num telemóvel, passados uns minutos): larga a
 * memória dos gráficos, e volta a abrir da gravação quando se olha para ele. `sleep` diz se pode ser, e pára tudo.
 */
export function restWhenHidden(engine: Engine, phone: boolean, sleep: () => boolean, wake: () => void) {
  let resting = false, timer = 0;
  const rest = () => {
    if (resting || !document.hidden || !sleep()) return;
    resting = true;
    engine.stopRenderLoop(); engine.dispose();
    const note = document.createElement('div'); note.className = 'trouble'; note.textContent = t('glBack'); document.body.append(note);
  };
  line?.addEventListener('message', e => { if (e.data === 'lugar') rest(); });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    if (document.hidden) { if (phone) timer = window.setTimeout(rest, IDLE); } else if (resting) wake();
  });
}

/** O ecrã ficou sem 3D a meio do jogo. Quase sempre volta sozinho; se não voltar em poucos segundos, `lost` trata disso. */
export function watchLoss(engine: Engine, lost: () => void) {
  let timer = 0;
  const wait = () => { timer = window.setTimeout(() => (document.hidden ? wait() : lost()), 4000); };
  engine.onContextLostObservable.add(() => { clearTimeout(timer); wait(); });
  engine.onContextRestoredObservable.add(() => clearTimeout(timer));
}

/** Diz o que correu mal, em palavras de gente, com um botão para tentar outra vez. */
export function trouble(kind: 'open' | 'lost' | 'load', retry: () => void, detail = '') {
  document.querySelector('.trouble')?.remove();
  const box = document.createElement('div'), card = document.createElement('div'), title = document.createElement('h2'), again = document.createElement('button');
  box.className = 'trouble'; box.setAttribute('role', 'alert');
  title.textContent = t(kind === 'load' ? 'glLoad' : kind === 'lost' ? 'glLost' : 'glOpen');
  card.append(title, ...(kind === 'load' ? ['glNet'] as const : ['glWhy', 'glStill'] as const).map(k => { const p = document.createElement('p'); p.textContent = t(k); return p; }));
  again.textContent = t('glRetry'); again.onclick = retry; card.append(again);
  if (detail) { const small = document.createElement('small'); small.textContent = detail; card.append(small); }
  box.append(card); document.body.append(box); again.focus();
}
