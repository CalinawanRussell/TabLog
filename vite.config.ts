import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

const root = import.meta.dirname

// Multi-entry build for Chrome Extension MV3:
// - popup.html     → extension popup
// - dashboard.html → full dashboard tab
// - background.js  → service worker (separate entry, not HTML)
export default defineConfig({
  plugins: [react(), tailwindcss()],

  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Chrome extensions don't support <link rel="modulepreload"> —
    // disable it to eliminate the preload warnings in chrome://extensions
    modulePreload: false,
    rollupOptions: {
      input: {
        popup:      resolve(root, 'popup.html'),
        dashboard:  resolve(root, 'dashboard.html'),
        background: resolve(root, 'src/background/index.ts'),
      },
      output: {
        // Service worker must be a flat JS file at the root of dist/
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background') return 'background.js'
          return 'assets/[name]-[hash].js'
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },

  // Needed so Vite serves popup.html and dashboard.html during development
  server: {
    port: 5173,
  },
})
