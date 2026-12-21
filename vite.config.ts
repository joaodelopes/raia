import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  plugins: [
    VitePWA({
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
});
