import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const MEDIAPIPE_VERSION = '1.2.3'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  const read = (key, fallback) => env[`VITE_${key}`] ?? env[key] ?? fallback
  const number = (key, fallback) => {
    const value = Number(read(key, fallback))
    return Number.isFinite(value) ? value : fallback
  }

  const appConfig = {
    HEAD_SENSITIVITY_X: number('HEAD_SENSITIVITY_X', 1.5),
    HEAD_SENSITIVITY_Y: number('HEAD_SENSITIVITY_Y', 1.5),
    HEAD_DEADZONE: number('HEAD_DEADZONE', 0.08),
    BLINK_EAR_THRESHOLD: number('BLINK_EAR_THRESHOLD', 0.22),
    BLINK_EAR_DROP_RATIO: number('BLINK_EAR_DROP_RATIO', 0.15),
    BLINK_SCORE_THRESHOLD: number('BLINK_SCORE_THRESHOLD', 0.5),
    BLINK_HOLD_DURATION_MS: number('BLINK_HOLD_DURATION_MS', 500),
    VOICE_ENGINE: String(read('VOICE_ENGINE', 'WEB_SPEECH')).toUpperCase(),
    HANDY_TRIGGER_HOTKEY: String(read('HANDY_TRIGGER_HOTKEY', 'ctrl+alt+h')),
    HANDY_BRIDGE_URL: String(read('HANDY_BRIDGE_URL', 'http://127.0.0.1:8765/trigger')),
    DEFAULT_HOME_URL: String(read('DEFAULT_HOME_URL', 'https://www.wikipedia.org')),
    SPEECH_LANG: String(read('SPEECH_LANG', 'pt-BR')),
    DOUBLE_BLINK_MS: number('DOUBLE_BLINK_MS', 900),
    TOPBAR_HEAD_PITCH: number('TOPBAR_HEAD_PITCH', 0.42),
    MEDIAPIPE_WASM_URL: String(
      read('MEDIAPIPE_WASM_URL', `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`),
    ),
    FACE_LANDMARKER_MODEL_URL: String(
      read(
        'FACE_LANDMARKER_MODEL_URL',
        'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      ),
    ),
  }

  // Também exporta como VITE_* para que import.meta.env funcione no dev server.
  for (const [key, value] of Object.entries(appConfig)) {
    process.env[`VITE_${key}`] = String(value)
  }

  return {
    plugins: [react()],
    define: {
      __APP_CONFIG__: JSON.stringify(appConfig),
    },
    server: {
      host: true,
      port: 5173,
    },
  }
})
