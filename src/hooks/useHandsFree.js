import { useCallback, useRef, useState } from 'react'
import config from '../config/env'
import { clamp01 } from '../utils/faceMath'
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
 * Máquina de estados da interação mãos-livres:
 *  - nível 0: grade 3x2 sobre a área de trabalho
 *  - nível 1: subgrade 3x2 dentro do quadrante escolhido
 *  - zonas "topbar"/"bottombar": ações de rolagem selecionadas com piscada
 *
 * Piscada longa confirma; dupla piscada ou chacoalhão cancelam o zoom.
 */
export function useHandsFree({ onActivate, onCancel, onScrollControl } = {}) {
  const callbacks = useRef({ onActivate, onCancel, onScrollControl })
  callbacks.current = { onActivate, onCancel, onScrollControl }

  const state = useRef({
    pointer: { x: 0.5, y: 0.5 },
    level: 0,
    zone: 'content',
    zoomRect: null,
    selectedIndex: 0,
    closedAt: 0,
    closed: false,
    lastBlinkAt: 0,
    cooldownUntil: 0,
    yawSamples: [],
    shakeCooldownUntil: 0,
    lastDisplayAt: 0,
    earBaseline: null,
  })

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

  const cancelZoom = useCallback(() => {
    const current = state.current
    const hadZoom = current.level === 1 || current.zone === 'topbar'
    current.level = 0
    current.zone = 'content'
    current.zoomRect = null
    current.lastBlinkAt = 0
    current.yawSamples = []
    publish({ level: 0, zone: 'content', zoomRect: null, progress: 0 })
    if (hadZoom) callbacks.current.onCancel?.()
  }, [publish])

  const completeBlink = useCallback(
    (now, index, col, row) => {
      const current = state.current

      // Dupla piscada cancela apenas um zoom ativo, não uma ação de rolagem.
      if (
        current.level === 1 &&
        now - current.lastBlinkAt < config.DOUBLE_BLINK_MS
      ) {
        current.lastBlinkAt = 0
        cancelZoom()
        return
      }
      current.lastBlinkAt = now

      if (current.zone === 'topbar' || current.zone === 'bottombar') {
        return
      }

      if (current.level === 0) {
        current.level = 1
        current.zoomRect = {
          x: col / 3,
          y: row / 2,
          w: 1 / 3,
          h: 1 / 2,
        }
        current.pointer = {
          x: current.zoomRect.x + current.zoomRect.w / 2,
          y: current.zoomRect.y + current.zoomRect.h / 2,
        }
        return
      }

      const rect = current.zoomRect
      if (rect) {
        const localX = clamp01((current.pointer.x - rect.x) / rect.w)
        const localY = clamp01((current.pointer.y - rect.y) / rect.h)
        const subCol = Math.min(2, Math.floor(localX * 3))
        const subRow = Math.min(1, Math.floor(localY * 2))
        const point = {
          x: rect.x + ((subCol + 0.5) / 3) * rect.w,
          y: rect.y + ((subRow + 0.5) / 2) * rect.h,
        }
        callbacks.current.onActivate?.(point)
      }
      current.level = 0
      current.zoomRect = null
    },
    [cancelZoom],
  )

  const handleFrame = useCallback(
    (frame) => {
      const current = state.current
      const now = frame.timestamp || performance.now()

      if (!frame.hasFace) {
        current.closedAt = 0
        current.closed = false
        publish({ hasFace: false, closed: false, progress: 0 })
        return
      }

      const { yaw, pitch, ear, blinkScore } = frame
      const deadzone = config.HEAD_DEADZONE

      if (current.level === 0) {
        const topbarPitch = Math.abs(config.TOPBAR_HEAD_PITCH)
        const upward = Math.sign(config.TOPBAR_HEAD_PITCH || 1) * pitch
        let nextZone = current.zone
        if (upward > topbarPitch) {
          nextZone = 'topbar'
        } else if (upward < -topbarPitch) {
          nextZone = 'bottombar'
        } else if (current.zone === 'topbar' && upward < topbarPitch * 0.7) {
          nextZone = 'content'
        } else if (
          current.zone === 'bottombar' &&
          upward > -topbarPitch * 0.7
        ) {
          nextZone = 'content'
        }
        if (nextZone !== current.zone) {
          current.zone = nextZone
          if (nextZone === 'topbar') {
            callbacks.current.onScrollControl?.('up')
          } else if (nextZone === 'bottombar') {
            callbacks.current.onScrollControl?.('down')
          }
        }
      }

      if (Math.abs(yaw) > deadzone || Math.abs(pitch) > deadzone) {
        // A compressão pelo tamanho do retângulo (rect.w/rect.h, abaixo) já
        // dá a precisão fina esperada do zoom: a mesma amplitude de
        // movimento da cabeça usada no nível 1 cobre o subquadrante inteiro,
        // que é visualmente menor. Um ganho extra aqui dobraria a redução de
        // sensibilidade e travaria o cursor dentro do zoom.
        let x = clamp01(0.5 + yaw * config.HEAD_SENSITIVITY_X)
        let y =
          current.zone !== 'content'
            ? 0.5
            : clamp01(0.5 - pitch * config.HEAD_SENSITIVITY_Y)
        if (current.level === 1 && current.zoomRect) {
          const rect = current.zoomRect
          x = clamp01(rect.x + x * rect.w)
          y = clamp01(rect.y + y * rect.h)
        }
        current.pointer = { x, y }
      }

      // Dentro do zoom (nível 1), o cursor fica restrito a 1/3 x 1/2 da
      // tela (o zoomRect), então col/row precisam ser calculados em relação
      // a esse retângulo, não em relação à tela inteira — senão o resultado
      // quase nunca muda e o destaque fica preso na mesma subcélula.
      let col
      let row
      if (current.level === 1 && current.zoomRect) {
        const rect = current.zoomRect
        const localX = clamp01((current.pointer.x - rect.x) / rect.w)
        const localY = clamp01((current.pointer.y - rect.y) / rect.h)
        col = Math.min(2, Math.floor(localX * 3))
        row = Math.min(1, Math.floor(localY * 2))
      } else {
        const columns = current.zone === 'content' ? 3 : 1
        col = Math.min(columns - 1, Math.floor(current.pointer.x * columns))
        row =
          current.zone !== 'content'
            ? 0
            : Math.min(1, Math.floor(current.pointer.y * 2))
      }
      const index = row * 3 + col

      // Chacoalhão: uma inversão rápida de yaw cancela o zoom. Limiares mais
      // tolerantes que a versão original (que exigia 2 inversões acima de
      // 14° em até 450ms cada — na prática quase impossível de disparar de
      // forma confiável com câmeras/FPS variáveis).
      if (Math.abs(yaw) > 0.16) {
        const samples = current.yawSamples
        const last = samples[samples.length - 1]
        if (!last || now - last.t > 30) samples.push({ value: yaw, t: now })
        while (samples.length && now - samples[0].t > 1100) samples.shift()
        let flips = 0
        for (let i = 1; i < samples.length; i += 1) {
          const before = samples[i - 1]
          const after = samples[i]
          const delta = after.t - before.t
          if (before.value * after.value < 0 && delta > 30 && delta < 650) {
            flips += 1
          }
        }
        if (
          flips >= 1 &&
          now > current.shakeCooldownUntil &&
          current.level === 1
        ) {
          current.shakeCooldownUntil = now + 1500
          cancelZoom()
        }
      }

      // Threshold adaptativo: aprende o EAR médio de "olho aberto" e dispara
      // quando houver uma queda relativa (BLINK_EAR_DROP_RATIO) a partir dele.
      // Isso cobre pessoas cujo EAR fechado não cai abaixo do threshold fixo
      // (ex.: olhos naturalmente mais estreitos). O threshold fixo continua
      // valendo como piso de segurança (OR), preservando o comportamento de
      // quem já tinha boa separação absoluta entre aberto e fechado.
      if (current.earBaseline == null) current.earBaseline = ear
      const adaptiveThreshold =
        current.earBaseline * (1 - config.BLINK_EAR_DROP_RATIO)
      const earClosed = ear < adaptiveThreshold || ear < config.BLINK_EAR_THRESHOLD

      // Sinal principal quando disponível: o classificador de piscada do
      // próprio MediaPipe (blendshapes eyeBlinkLeft/eyeBlinkRight), treinado
      // na aparência ao redor do olho, não só na posição dos pontos. É mais
      // robusto que o EAR geométrico para formatos de olho onde a pálpebra
      // fechada não desloca os landmarks o suficiente para abaixar o EAR.
      const hasBlinkScore = Number.isFinite(blinkScore)
      const closed = hasBlinkScore
        ? blinkScore > config.BLINK_SCORE_THRESHOLD
        : earClosed

      let progress = 0
      if (closed) {
        if (!current.closedAt) current.closedAt = now
        progress = clamp01(
          (now - current.closedAt) / config.BLINK_HOLD_DURATION_MS,
        )
        if (progress >= 1 && now >= current.cooldownUntil) {
          completeBlink(now, index, col, row)
          current.closedAt = 0
          progress = 0
          current.cooldownUntil = now + 180
        }
      } else {
        if (current.closedAt) current.cooldownUntil = now + 120
        current.closedAt = 0
        const smoothing = 0.08
        current.earBaseline =
          current.earBaseline * (1 - smoothing) + ear * smoothing
      }
      current.closed = closed

      if (now - current.lastDisplayAt > 120) {
        current.lastDisplayAt = now
        publish({
          displayMetrics: {
            ear,
            earLeft: frame.earLeft,
            earRight: frame.earRight,
            earBaseline: current.earBaseline,
            earThreshold: Math.max(adaptiveThreshold, config.BLINK_EAR_THRESHOLD),
            blinkScore: hasBlinkScore ? blinkScore : null,
            blinkScoreLeft: frame.blinkScoreLeft,
            blinkScoreRight: frame.blinkScoreRight,
            usingBlinkScore: hasBlinkScore,
            yawDeg: frame.yawDeg,
            pitchDeg: frame.pitchDeg,
            rollDeg: frame.rollDeg,
            fps: frame.fps,
            poseSource: frame.poseSource,
            hasFace: true,
            closed,
          },
        })
      }

      current.selectedIndex = col + row * 3
      publish({
        hasFace: true,
        closed,
        level: current.level,
        zone: current.zone,
        zoomRect: current.zoomRect,
        selectedIndex: current.selectedIndex,
        progress: Math.round(progress * 20) / 20,
        pointer: current.pointer,
      })
    },
    [cancelZoom, completeBlink, publish],
  )

  const tracking = useFaceTracking(handleFrame)

  return {
    ...tracking,
    ...view,
    cancelZoom,
  }
}
