import { useCallback, useRef, useState } from 'react'
import { createHandsFreeEngine } from '../core/handsFreeEngine'
import { useFaceTracking } from './useFaceTracking'

const EMPTY_METRICS = {
  ear: 0,
  earLeft: 0,
  earRight: 0,
  earBaseline: 0,
  earThreshold: 0,
  blinkScore: null,
  blinkScoreLeft: null,
  blinkScoreRight: null,
  usingBlinkScore: false,
  yawDeg: 0,
  pitchDeg: 0,
  rollDeg: 0,
  fps: 0,
  poseSource: '-',
  hasFace: false,
  closed: false,
}

/**
 * Casca React em volta do motor mãos-livres (src/core/handsFreeEngine.js,
 * compartilhado com a extensão do Chrome): liga a webcam, alimenta o motor a
 * cada frame e publica o estado visível pro React só quando algo muda.
 *
 * directMode: sem quadrantes nem zoom — a piscada no nível 0 já clica no alvo
 * mais próximo do ponteiro (usado na calculadora).
 */
export function useHandsFree({ onActivate, onCancel, onScrollControl, directMode = false } = {}) {
  const callbacks = useRef({ onActivate, onCancel, onScrollControl, directMode })
  callbacks.current = { onActivate, onCancel, onScrollControl, directMode }

  const [view, setView] = useState({
    level: 0,
    zone: 'content',
    zoomRect: null,
    selectedIndex: 0,
    progress: 0,
    pointer: { x: 0.5, y: 0.5 },
    hasFace: false,
    closed: false,
    displayMetrics: EMPTY_METRICS,
  })
  const viewRef = useRef(view)

  // Só re-renderiza quando algo visível muda (o ponteiro é arredondado a 1%).
  const publish = useCallback((patch) => {
    const normalized = { ...patch }
    if (normalized.pointer) {
      normalized.pointer = {
        x: Math.round(normalized.pointer.x * 100) / 100,
        y: Math.round(normalized.pointer.y * 100) / 100,
      }
    }
    const next = { ...viewRef.current, ...normalized }
    const changed = Object.keys(normalized).some((key) => {
      if (key === 'pointer') {
        return (
          next.pointer.x !== viewRef.current.pointer.x ||
          next.pointer.y !== viewRef.current.pointer.y
        )
      }
      return next[key] !== viewRef.current[key]
    })
    if (changed) {
      viewRef.current = next
      setView(next)
    }
  }, [])

  const engineRef = useRef(null)
  if (!engineRef.current) {
    engineRef.current = createHandsFreeEngine({
      getCallbacks: () => callbacks.current,
      emit: publish,
    })
  }
  const engine = engineRef.current

  const tracking = useFaceTracking(engine.handleFrame)

  return {
    ...tracking,
    ...view,
    cancelZoom: engine.cancelZoom,
    zoomTo: engine.zoomTo,
  }
}
