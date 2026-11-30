/**
 * Camada de configuração: lê o .env injetado pelo Vite (vite.config.js) e
 * aplica valores padrão + normalizações. Nenhuma chave secreta é usada aqui.
 * No dev server usamos import.meta.env; no build, o __APP_CONFIG__ definido no
 * vite.config.js também está disponível.
 */

const injected = (() => {
  try {
    return typeof __APP_CONFIG__ === 'undefined' ? {} : __APP_CONFIG__
  } catch {
    return {}
  }
})()

const fromViteEnv = (key) => import.meta.env?.[`VITE_${key}`]

const defaults = {
  HEAD_SENSITIVITY_X: 1.5,
  HEAD_SENSITIVITY_Y: 1.5,
  HEAD_DEADZONE: 0.08,
  BLINK_EAR_THRESHOLD: 0.22,
  BLINK_EAR_DROP_RATIO: 0.15,
  BLINK_SCORE_THRESHOLD: 0.5,
  BLINK_HOLD_DURATION_MS: 500,
  VOICE_ENGINE: 'WEB_SPEECH',
  HANDY_TRIGGER_HOTKEY: 'ctrl+alt+h',
  HANDY_BRIDGE_URL: 'http://127.0.0.1:8765/trigger',
  DEFAULT_HOME_URL: 'https://www.wikipedia.org',
  SPEECH_LANG: 'pt-BR',
  DOUBLE_BLINK_MS: 900,
  TOPBAR_HEAD_PITCH: 0.42,
  MEDIAPIPE_WASM_URL:
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm',
  FACE_LANDMARKER_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
}

const numericKeys = new Set([
  'HEAD_SENSITIVITY_X',
  'HEAD_SENSITIVITY_Y',
  'HEAD_DEADZONE',
  'BLINK_EAR_THRESHOLD',
  'BLINK_EAR_DROP_RATIO',
  'BLINK_SCORE_THRESHOLD',
  'BLINK_HOLD_DURATION_MS',
  'DOUBLE_BLINK_MS',
  'TOPBAR_HEAD_PITCH',
])

const config = Object.freeze(
  Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const raw = fromViteEnv(key) ?? injected[key] ?? fallback
      if (!numericKeys.has(key)) return [key, String(raw)]
      const value = Number(raw)
      return [key, Number.isFinite(value) ? value : fallback]
    }),
  ),
)

if (!['WEB_SPEECH', 'HANDY_SHORTCUT'].includes(config.VOICE_ENGINE)) {
  throw new Error(`VOICE_ENGINE inválido: ${config.VOICE_ENGINE}`)
}

const KEY_MAP = {
  ctrl: 'Control',
  control: 'Control',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
  win: 'Meta',
  cmd: 'Meta',
  esc: 'Escape',
  enter: 'Enter',
}

/** "ctrl+alt+h" -> ["Control", "Alt", "h"] para KeyboardEvent. */
export function parseHotkey(hotkey) {
  return String(hotkey)
    .split('+')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .map((part) => KEY_MAP[part] ?? part)
}

export default config
