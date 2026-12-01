import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'vite'

/**
 * Build do script injetado nas páginas (content script). Content scripts não
 * podem ser módulos ES, então sai um único arquivo IIFE (dist/content.js),
 * gerado DEPOIS do build principal (emptyOutDir: false).
 */
const here = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: here,
  publicDir: false,
  define: {
    // Mesmos valores do painel (vite.config.js); o motor lê daqui.
    __APP_CONFIG__: JSON.stringify({
      HEAD_SENSITIVITY_X: 1.5,
      HEAD_SENSITIVITY_Y: 1.5,
      HEAD_DEADZONE: 0.08,
      BLINK_EAR_THRESHOLD: 0.22,
      BLINK_EAR_DROP_RATIO: 0.15,
      BLINK_SCORE_THRESHOLD: 0.5,
      BLINK_HOLD_DURATION_MS: 500,
      VOICE_ENGINE: 'WEB_SPEECH',
      SPEECH_LANG: 'pt-BR',
      TOPBAR_HEAD_PITCH: 0.42,
    }),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: resolve(here, 'dist'),
    emptyOutDir: false,
    lib: {
      entry: resolve(here, 'src/content/index.js'),
      formats: ['iife'],
      name: 'HandsFreeContent',
      fileName: () => 'content.js',
    },
  },
})
