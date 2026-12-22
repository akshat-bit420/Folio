import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the app under /Folio/ (repo name, capital F). Dev
// stays at / so HMR keeps working; a custom domain can build with '/' by
// setting VITE_BASE (for example: VITE_BASE=/ npm run build).
const PAGES_BASE = '/Folio/'

// Colors lifted from the Kindle theme tokens (src/themes/kindle.css):
// --paper #e8e6dd is the e-ink paper tone, --chrome #ddd9ce the bezel chrome.
const KINDLE_PAPER = '#e8e6dd'
const KINDLE_CHROME = '#ddd9ce'

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE ?? (mode === 'production' ? PAGES_BASE : '/')

  return {
    plugins: [
      react(),
      VitePWA({
        // Never silently replace the running app: the UI shows an
        // "Update available" toast and reloads only when the user asks.
        registerType: 'prompt',
        injectRegister: 'auto',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Folio',
          short_name: 'Folio',
          description:
            'Private PDF reader and study desk. Your books never leave your device.',
          id: './',
          start_url: './',
          scope: base,
          display: 'standalone',
          orientation: 'any',
          background_color: KINDLE_PAPER,
          theme_color: KINDLE_CHROME,
          lang: 'en',
          categories: ['books', 'education', 'productivity'],
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // The pdf.js worker is inlined into the JS bundle, so one asset
          // can exceed the default 2 MiB cap. 10 MiB keeps everything.
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs,wasm}'],
          navigateFallback: `${base}index.html`,
          cleanupOutdatedCaches: true,
        },
        // The service worker is a production concern: leaving it off in dev
        // keeps HMR untouched. Offline behaviour is tested via `vite preview`.
        devOptions: { enabled: false },
      }),
    ],
    base,
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    optimizeDeps: {
      include: ['pdfjs-dist'],
    },
  }
}) 