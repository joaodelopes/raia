import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Junta os binários (.bin, .f32) da versão para link num JSON em base64, um por linha (ver src/assets.ts). */
function packBinaries(outDir: string): Plugin {
  return {
    name: 'raia-binarios',
    apply: 'build',
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter(f => f.isFile() && /\.(bin|f32)$/.test(f.name)).map(f => join(f.parentPath, f.name)).sort();
      if (!files.length) return;
      const rows = files.map(f => JSON.stringify({ path: relative(outDir, f).replace(/\\/g, '/'), data: readFileSync(f).toString('base64') }));
      writeFileSync(join(outDir, 'data/binarios.json'), `[\n${rows.join(',\n')}\n]\n`);
      for (const f of files) rmSync(f);
    }
  };
}

/** Ao desenvolver, a sala é a do servidor (`npm run servidor`), se estiver ligado. */
const proxy = { '/sala': { target: 'ws://localhost:8080', ws: true } };

// `npm run build:link`: versão para jogar num link (página dentro de outra), sem instalação nem service worker.
export default defineConfig(({ mode }) => ({
  base: './',
  server: { proxy }, preview: { proxy },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, outDir: mode === 'link' ? 'dist-link' : 'dist',
    // no link, um só ficheiro de código com nome fixo: cada versão nova substitui a anterior
    ...(mode === 'link' ? { rolldownOptions: { output: { codeSplitting: false, entryFileNames: 'jogo.js' } } } : {}) },
  plugins: [
    ...(mode === 'link' ? [packBinaries('dist-link')] : []),
    VitePWA({
      disable: mode === 'link',
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'data/*'],
      manifest: {
        name: 'Raia',
        short_name: 'Raia',
        description: 'Constrói e defende um reino na Raia Alentejana.',
        lang: 'pt-PT',
        theme_color: '#2f3b2a',
        background_color: '#f3ead8',
        display: 'fullscreen',
        orientation: 'landscape',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,webp,bin,svg,json,f32,woff2}'],
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024
      }
    })
  ]
}));
