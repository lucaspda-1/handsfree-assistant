import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Build da extensão do Chrome (Manifest V3), separado do app principal:
 *   npm run build:ext  ->  extension/dist  (carregar como "sem compactação")
 *
 * Extensões MV3 não podem executar código remoto, então o WASM do MediaPipe
 * é copiado do node_modules pra dentro do pacote (pasta /wasm). O modelo do
 * rosto (.task) é só dado e continua sendo baixado em tempo de execução.
 */
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const appConfig = {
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
  // Caminho dentro da própria extensão (chrome-extension://<id>/wasm).
  MEDIAPIPE_WASM_URL: '/wasm',
  FACE_LANDMARKER_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
}

function copyMediapipeWasm() {
  return {
    name: 'copy-mediapipe-wasm',
    closeBundle() {
      cpSync(
        resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm'),
        resolve(here, 'dist/wasm'),
        { recursive: true },
      )
    },
  }
}

export default defineConfig({
  root: here,
  base: './',
  publicDir: resolve(here, 'public'),
  plugins: [react(), copyMediapipeWasm()],
  define: {
    __APP_CONFIG__: JSON.stringify(appConfig),
  },
  build: {
    outDir: resolve(here, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: resolve(here, 'sidepanel.html'),
        permission: resolve(here, 'permission.html'),
      },
    },
  },
})
