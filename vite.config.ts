import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pacotes } from './tools/pacotes.ts';

/** Ao desenvolver, a sala é a do servidor (`npm run servidor`), se estiver ligado. */
const proxy = { '/sala': { target: 'ws://localhost:8080', ws: true } };

// `npm run build:link`: versão para jogar num link (página dentro de outra), sem instalação nem service worker.
export default defineConfig(({ mode }) => ({
  base: './',
  // Só as peças do Babylon que o jogo usa (src/babylon.ts): o ficheiro do jogo fica com menos de metade.
  resolve: { alias: [{ find: /^@babylonjs\/core$/, replacement: fileURLToPath(new URL('src/babylon.ts', import.meta.url)) }] },
  server: { proxy }, preview: { proxy },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, outDir: mode === 'link' ? 'dist-link' : 'dist',
    // no link, um só ficheiro de código com nome fixo: cada versão nova substitui a anterior
    ...(mode === 'link' ? { rolldownOptions: { output: { codeSplitting: false, entryFileNames: 'jogo.js' } } } : {}) },
  plugins: [
    pacotes(mode === 'link' ? 'dist-link' : 'dist', mode === 'link'),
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
        globPatterns: ['**/*.{js,css,html,png,jpg,webp,bin,svg,json,woff2}'],
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024
      }
    })
  ]
}));
