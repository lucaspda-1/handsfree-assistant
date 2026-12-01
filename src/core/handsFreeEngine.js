import config from '../config/env'
import { clamp01 } from '../utils/faceMath'

/**
 * Motor da interação mãos-livres, SEM React — usado pelo app (via
 * useHandsFree) e pela extensão do Chrome (script injetado nas páginas), pra
 * que os ajustes de cursor/piscada/chacoalhão valham igual nos dois.
 *
 *  - nível 0: grade 3x2 sobre a área de trabalho
 *  - nível 1: zoom num quadrante (alvos reais lá dentro)
 *  - zonas "topbar"/"bottombar": inclinação forte pra cima/baixo = rolagem
 *
 * Piscada longa confirma; chacoalhão (ou "cancelar") cancela o zoom. Não há
 * dupla piscada: ela era confundida com a piscada de seleção logo depois de
 * entrar no zoom.
 *
 * @param {object} options
 * @param {() => {onActivate?, onCancel?, onScrollControl?, directMode?}} options.getCallbacks
 *   Lido a cada uso (permite trocar callbacks sem recriar o motor).
 *   - onActivate(point) -> true pra continuar no zoom (teclas do teclado)
 *   - directMode: sem quadrantes/zoom; a piscada no nível 0 já clica
 * @param {(patch: object) => void} options.emit  Mudanças de estado visíveis.
 */
export function createHandsFreeEngine({ getCallbacks, emit }) {
  const state = {
    pointer: { x: 0.5, y: 0.5 },
    level: 0,
    zone: 'content',
    zoomRect: null,
    selectedIndex: 0,
    closedAt: 0,
    closed: false,
    awaitingOpen: false,
    smoothYaw: null,
    smoothPitch: null,
    cooldownUntil: 0,
    yawSamples: [],
    shakeCooldownUntil: 0,
    lastDisplayAt: 0,
    earBaseline: null,
  }

  const callbacks = () => getCallbacks?.() ?? {}

  function cancelZoom() {
    const hadZoom = state.level === 1 || state.zone === 'topbar'
    state.level = 0
    state.zone = 'content'
    state.zoomRect = null
    state.yawSamples = []
    emit({ level: 0, zone: 'content', zoomRect: null, progress: 0 })
    if (hadZoom) callbacks().onCancel?.()
  }

  // Entra direto no zoom de um quadrante, sem piscada (ex.: a confirmação do
  // "apagar tudo" por voz abre o grupo da pergunta no teclado). Se já estiver
  // nesse mesmo quadrante, não faz nada (evita re-medir à toa).
  function zoomTo(col, row) {
    const x = col / 3
    const y = row / 2
    if (state.level === 1 && state.zoomRect?.x === x && state.zoomRect?.y === y) return
    state.level = 1
    state.zone = 'content'
    state.yawSamples = []
    state.zoomRect = { x, y, w: 1 / 3, h: 1 / 2 }
    state.pointer = { x: x + 1 / 6, y: y + 1 / 4 }
    emit({
      level: 1,
      zone: 'content',
      zoomRect: state.zoomRect,
      pointer: state.pointer,
      progress: 0,
    })
  }

  function completeBlink(col, row) {
    if (state.zone === 'topbar' || state.zone === 'bottombar') return

    if (state.level === 0 && callbacks().directMode) {
      callbacks().onActivate?.({ x: state.pointer.x, y: state.pointer.y })
      return
    }

    if (state.level === 0) {
      state.level = 1
      // Descarta o movimento feito pra escolher o quadrante, senão ele
      // poderia ser lido como chacoalhão logo ao entrar no zoom.
      state.yawSamples = []
      state.zoomRect = { x: col / 3, y: row / 2, w: 1 / 3, h: 1 / 2 }
      state.pointer = {
        x: state.zoomRect.x + state.zoomRect.w / 2,
        y: state.zoomRect.y + state.zoomRect.h / 2,
      }
      return
    }

    if (state.zoomRect) {
      // Usa a posição REAL do ponteiro — a mesma usada pra destacar o alvo
      // (antes ia pro centro de uma subcélula 3x2 e clicava no vizinho).
      // onActivate devolve true quando o alvo pede pra continuar no zoom
      // (ex.: teclas do teclado virtual).
      const keepZoom = callbacks().onActivate?.({ x: state.pointer.x, y: state.pointer.y })
      if (keepZoom) return
    }
    state.level = 0
    state.zoomRect = null
  }

  function handleFrame(frame) {
    const now = frame.timestamp || performance.now()

    if (!frame.hasFace) {
      state.closedAt = 0
      state.closed = false
      emit({ hasFace: false, closed: false, progress: 0 })
      return
    }

    const { yaw, pitch, ear, blinkScore } = frame
    const deadzone = config.HEAD_DEADZONE

    if (state.level === 0) {
      const topbarPitch = Math.abs(config.TOPBAR_HEAD_PITCH)
      const upward = Math.sign(config.TOPBAR_HEAD_PITCH || 1) * pitch
      let nextZone = state.zone
      if (upward > topbarPitch) nextZone = 'topbar'
      else if (upward < -topbarPitch) nextZone = 'bottombar'
      else if (state.zone === 'topbar' && upward < topbarPitch * 0.7) nextZone = 'content'
      else if (state.zone === 'bottombar' && upward > -topbarPitch * 0.7) nextZone = 'content'
      if (nextZone !== state.zone) {
        state.zone = nextZone
        if (nextZone === 'topbar') callbacks().onScrollControl?.('up')
        else if (nextZone === 'bottombar') callbacks().onScrollControl?.('down')
      }
    }

    // Suavização leve (média móvel exponencial) só pro cursor: tira a
    // tremedeira da câmera sem atrasar perceptivelmente (~100 ms a 30 fps).
    // Zona de rolagem e chacoalhão continuam usando o valor cru.
    const SMOOTHING = 0.35
    state.smoothYaw = state.smoothYaw == null ? yaw : state.smoothYaw + (yaw - state.smoothYaw) * SMOOTHING
    state.smoothPitch =
      state.smoothPitch == null ? pitch : state.smoothPitch + (pitch - state.smoothPitch) * SMOOTHING

    // Zona morta CONTÍNUA, por eixo: dentro dela o eixo fica no centro; fora
    // dela o cursor parte do centro, sem salto (a versão anterior congelava o
    // cursor e deixava o meio da tela inalcançável). O ganho é compensado pra
    // borda da tela continuar no mesmo ângulo de antes.
    const axis = (value, sensitivity) => {
      const reach = 0.5 / sensitivity // ângulo que leva o eixo até a borda
      const magnitude = Math.max(0, Math.abs(value) - deadzone)
      const gain = reach > deadzone ? reach / (reach - deadzone) : 1
      return Math.sign(value) * magnitude * gain * sensitivity
    }
    // No zoom, a compressão pelo retângulo já dá a precisão fina; um ganho
    // extra travaria o cursor.
    let x = clamp01(0.5 + axis(state.smoothYaw, config.HEAD_SENSITIVITY_X))
    let y =
      state.zone !== 'content' ? 0.5 : clamp01(0.5 - axis(state.smoothPitch, config.HEAD_SENSITIVITY_Y))
    if (state.level === 1 && state.zoomRect) {
      const rect = state.zoomRect
      x = clamp01(rect.x + x * rect.w)
      y = clamp01(rect.y + y * rect.h)
    }
    state.pointer = { x, y }

    // col/row relativos ao zoomRect dentro do zoom, à tela inteira fora dele.
    let col
    let row
    if (state.level === 1 && state.zoomRect) {
      const rect = state.zoomRect
      const localX = clamp01((state.pointer.x - rect.x) / rect.w)
      const localY = clamp01((state.pointer.y - rect.y) / rect.h)
      col = Math.min(2, Math.floor(localX * 3))
      row = Math.min(1, Math.floor(localY * 2))
    } else {
      const columns = state.zone === 'content' ? 3 : 1
      col = Math.min(columns - 1, Math.floor(state.pointer.x * columns))
      row = state.zone !== 'content' ? 0 : Math.min(1, Math.floor(state.pointer.y * 2))
    }

    // Chacoalhão ("não" com a cabeça) cancela o zoom. Detecção RELATIVA:
    // idas e voltas do yaw em torno de onde a cabeça já está. Conta
    // inversões de direção com amplitude >= SHAKE_SWING; inversões seguidas
    // precisam estar a no máximo SHAKE_MAX_HALF_PERIOD_MS uma da outra (um
    // "não" de verdade é rápido, ~2–3 idas e voltas por segundo). São
    // necessárias 3 seguidas (direita-esquerda-direita-esquerda). Calibrado
    // em simulação pra NÃO disparar com: leitura/vai-e-volta mais lento,
    // olhar pro lado e voltar, uma única ida-e-volta rápida, ajuste de mira.
    const SHAKE_SWING = 0.18 // rad (~10°)
    const SHAKE_MAX_HALF_PERIOD_MS = 330
    const SHAKE_WINDOW_MS = 1600
    const SHAKE_REVERSALS = 3
    const samples = state.yawSamples
    samples.push({ value: yaw, t: now })
    while (samples.length && now - samples[0].t > SHAKE_WINDOW_MS) samples.shift()
    if (state.level === 1 && now > state.shakeCooldownUntil && samples.length > 3) {
      let reversals = 0
      let direction = 0
      let extreme = samples[0].value
      let lastReversalT = null
      for (let i = 1; i < samples.length; i += 1) {
        const { value, t } = samples[i]
        if (direction >= 0 && value > extreme) {
          extreme = value
          direction = 1
        } else if (direction <= 0 && value < extreme) {
          extreme = value
          direction = -1
        } else if (Math.abs(value - extreme) >= SHAKE_SWING) {
          // Inversão lenta demais em relação à anterior recomeça a contagem.
          const quick = lastReversalT == null || t - lastReversalT <= SHAKE_MAX_HALF_PERIOD_MS
          reversals = quick ? reversals + 1 : 1
          lastReversalT = t
          direction = -direction
          extreme = value
        }
      }
      if (reversals >= SHAKE_REVERSALS) {
        state.shakeCooldownUntil = now + 1500
        cancelZoom()
      }
    }

    // EAR adaptativo (fallback): aprende o EAR de "olho aberto" e dispara
    // numa queda relativa; o limiar fixo continua valendo como piso.
    if (state.earBaseline == null) state.earBaseline = ear
    const adaptiveThreshold = state.earBaseline * (1 - config.BLINK_EAR_DROP_RATIO)
    const earClosed = ear < adaptiveThreshold || ear < config.BLINK_EAR_THRESHOLD

    // Sinal principal: o classificador de piscada do MediaPipe (blendshapes).
    const hasBlinkScore = Number.isFinite(blinkScore)
    const closed = hasBlinkScore ? blinkScore > config.BLINK_SCORE_THRESHOLD : earClosed

    let progress = 0
    // Depois de uma piscada confirmada, só conta a próxima quando o olho
    // abrir de novo (senão segurar o olho fechado repetiria a ação).
    if (closed && state.awaitingOpen) {
      // Olho ainda fechado desde a última confirmação: não acumula.
    } else if (closed) {
      if (!state.closedAt) state.closedAt = now
      progress = clamp01((now - state.closedAt) / config.BLINK_HOLD_DURATION_MS)
      if (progress >= 1 && now >= state.cooldownUntil) {
        completeBlink(col, row)
        state.closedAt = 0
        progress = 0
        state.cooldownUntil = now + 180
        state.awaitingOpen = true
      }
    } else {
      state.awaitingOpen = false
      if (state.closedAt) state.cooldownUntil = now + 120
      state.closedAt = 0
      const smoothing = 0.08
      state.earBaseline = state.earBaseline * (1 - smoothing) + ear * smoothing
    }
    state.closed = closed

    if (now - state.lastDisplayAt > 120) {
      state.lastDisplayAt = now
      emit({
        displayMetrics: {
          ear,
          earLeft: frame.earLeft,
          earRight: frame.earRight,
          earBaseline: state.earBaseline,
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

    state.selectedIndex = col + row * 3
    emit({
      hasFace: true,
      closed,
      level: state.level,
      zone: state.zone,
      zoomRect: state.zoomRect,
      selectedIndex: state.selectedIndex,
      progress: Math.round(progress * 20) / 20,
      pointer: state.pointer,
    })
  }

  return { handleFrame, cancelZoom, zoomTo, state }
}
