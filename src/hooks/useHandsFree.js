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
 * Piscada longa confirma; chacoalhão (ou o botão/comando de voz "cancelar")
 * cancela o zoom. Não há mais dupla piscada: ela era confundida com a
 * piscada de seleção logo depois de entrar no zoom.
 */
export function useHandsFree({ onActivate, onCancel, onScrollControl, directMode = false } = {}) {
  // directMode: sem quadrantes nem zoom — a piscada no nível 0 já clica no
  // alvo mais próximo do ponteiro (usado na calculadora, cujas teclas são
  // grandes o bastante pra mirar direto).
  const callbacks = useRef({ onActivate, onCancel, onScrollControl, directMode })
  callbacks.current = { onActivate, onCancel, onScrollControl, directMode }

  const state = useRef({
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
    current.yawSamples = []
    publish({ level: 0, zone: 'content', zoomRect: null, progress: 0 })
    if (hadZoom) callbacks.current.onCancel?.()
  }, [publish])

  // Entra direto no zoom de um quadrante, sem piscada (ex.: a confirmação do
  // "apagar tudo" por voz abre o grupo da pergunta no teclado). Se já estiver
  // nesse mesmo quadrante, não faz nada (evita re-medir à toa).
  const zoomTo = useCallback(
    (col, row) => {
      const current = state.current
      const x = col / 3
      const y = row / 2
      if (current.level === 1 && current.zoomRect?.x === x && current.zoomRect?.y === y) return
      current.level = 1
      current.zone = 'content'
      current.yawSamples = []
      current.zoomRect = { x, y, w: 1 / 3, h: 1 / 2 }
      current.pointer = { x: x + 1 / 6, y: y + 1 / 4 }
      publish({
        level: 1,
        zone: 'content',
        zoomRect: current.zoomRect,
        pointer: current.pointer,
        progress: 0,
      })
    },
    [publish],
  )

  const completeBlink = useCallback(
    (col, row) => {
      const current = state.current

      if (current.zone === 'topbar' || current.zone === 'bottombar') {
        return
      }

      if (current.level === 0 && callbacks.current.directMode) {
        callbacks.current.onActivate?.({ x: current.pointer.x, y: current.pointer.y })
        return
      }

      if (current.level === 0) {
        current.level = 1
        // Descarta o movimento feito pra escolher o quadrante, senão ele
        // poderia ser lido como chacoalhão logo ao entrar no zoom.
        current.yawSamples = []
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
        // Usa a posição REAL do ponteiro — a mesma que o App usa pra destacar
        // o alvo. Antes o ponto era "arredondado" pro centro de uma das 6
        // subcélulas 3x2, então o clique ia pro alvo mais próximo desse
        // centro, não pro alvo destacado (ex.: destaque no LIMPAR, clique no
        // ⌫ vizinho), e grupos com mais de 6 teclas tinham teclas
        // inalcançáveis.
        const point = { x: current.pointer.x, y: current.pointer.y }
        // onActivate devolve true quando o alvo pede pra continuar no zoom
        // (ex.: teclas do teclado virtual, pra digitar várias letras do
        // mesmo grupo sem voltar à visão geral a cada uma).
        const keepZoom = callbacks.current.onActivate?.(point)
        if (keepZoom) return
      }
      current.level = 0
      current.zoomRect = null
    },
    [],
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

      // Suavização leve (média móvel exponencial) só pro cursor: tira a
      // tremedeira da câmera sem atrasar perceptivelmente (~100 ms a 30 fps).
      // Zona de rolagem e chacoalhão continuam usando o valor cru.
      const SMOOTHING = 0.35
      current.smoothYaw =
        current.smoothYaw == null ? yaw : current.smoothYaw + (yaw - current.smoothYaw) * SMOOTHING
      current.smoothPitch =
        current.smoothPitch == null
          ? pitch
          : current.smoothPitch + (pitch - current.smoothPitch) * SMOOTHING

      // Zona morta CONTÍNUA, por eixo: dentro dela o eixo fica no centro; fora
      // dela o cursor parte do centro, sem salto. (A versão anterior
      // congelava o cursor onde estava quando a cabeça ficava reta e, ao sair
      // da zona morta, já pulava ~12% pra longe do centro — o meio da tela,
      // ex.: a tecla 6 da calculadora, ficava inalcançável.) O ganho é
      // compensado pra borda da tela continuar no mesmo ângulo de antes.
      const axis = (value, sensitivity) => {
        const reach = 0.5 / sensitivity // ângulo que leva o eixo até a borda
        const magnitude = Math.max(0, Math.abs(value) - deadzone)
        const gain = reach > deadzone ? reach / (reach - deadzone) : 1
        return Math.sign(value) * magnitude * gain * sensitivity
      }
      // A compressão pelo tamanho do retângulo (rect.w/rect.h, abaixo) já dá
      // a precisão fina esperada do zoom: a mesma amplitude de movimento da
      // cabeça usada no nível 1 cobre o subquadrante inteiro, que é
      // visualmente menor. Um ganho extra aqui dobraria a redução de
      // sensibilidade e travaria o cursor dentro do zoom.
      let x = clamp01(0.5 + axis(current.smoothYaw, config.HEAD_SENSITIVITY_X))
      let y =
        current.zone !== 'content'
          ? 0.5
          : clamp01(0.5 - axis(current.smoothPitch, config.HEAD_SENSITIVITY_Y))
      if (current.level === 1 && current.zoomRect) {
        const rect = current.zoomRect
        x = clamp01(rect.x + x * rect.w)
        y = clamp01(rect.y + y * rect.h)
      }
      current.pointer = { x, y }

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
      // Chacoalhão ("não" com a cabeça) cancela o zoom. Detecção RELATIVA:
      // procura idas e voltas rápidas do yaw em torno de onde a cabeça já
      // está, em vez de exigir que ela cruze ±9° do centro da câmera (a
      // versão anterior falhava pra quem fica com a cabeça um pouco virada
      // ou faz um "não" curto). Conta inversões de direção com amplitude de
      // pelo menos SHAKE_SWING, e cada volta precisa ser RÁPIDA
      // (SHAKE_MAX_SWING_MS) — é isso que separa o "não" de quem só está
      // ajustando a mira entre teclas vizinhas, que é mais lento. 2 inversões
      // rápidas seguidas (ex.: direita→esquerda→direita) = chacoalhão. Uma só
      // não basta, pra não cancelar quando a pessoa só olha pro lado e volta.
      const SHAKE_SWING = 0.16 // rad (~9°) entre um extremo e o seguinte
      const SHAKE_MAX_SWING_MS = 400
      const SHAKE_WINDOW_MS = 1200
      const SHAKE_REVERSALS = 2
      const samples = current.yawSamples
      samples.push({ value: yaw, t: now })
      while (samples.length && now - samples[0].t > SHAKE_WINDOW_MS) samples.shift()
      if (current.level === 1 && now > current.shakeCooldownUntil && samples.length > 3) {
        let reversals = 0
        let direction = 0
        let extreme = samples[0].value
        let extremeT = samples[0].t
        for (let i = 1; i < samples.length; i += 1) {
          const { value, t } = samples[i]
          if (direction >= 0 && value > extreme) {
            extreme = value
            extremeT = t
            direction = 1
          } else if (direction <= 0 && value < extreme) {
            extreme = value
            extremeT = t
            direction = -1
          } else if (Math.abs(value - extreme) >= SHAKE_SWING) {
            // Voltou pelo menos SHAKE_SWING a partir do último extremo:
            // inversão de direção. Só conta se a volta foi rápida; uma volta
            // lenta quebra a sequência.
            reversals = t - extremeT <= SHAKE_MAX_SWING_MS ? reversals + 1 : 0
            direction = -direction
            extreme = value
            extremeT = t
          }
        }
        if (reversals >= SHAKE_REVERSALS) {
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
      // Depois de uma piscada confirmada, só conta a próxima quando o olho
      // abrir de novo — senão manter o olho fechado repetiria a ação a cada
      // BLINK_HOLD_DURATION_MS (ex.: digitar a mesma letra várias vezes
      // agora que o zoom do teclado não fecha sozinho).
      if (closed && current.awaitingOpen) {
        // Olho ainda fechado desde a última confirmação: não acumula.
      } else if (closed) {
        if (!current.closedAt) current.closedAt = now
        progress = clamp01(
          (now - current.closedAt) / config.BLINK_HOLD_DURATION_MS,
        )
        if (progress >= 1 && now >= current.cooldownUntil) {
          completeBlink(col, row)
          current.closedAt = 0
          progress = 0
          current.cooldownUntil = now + 180
          current.awaitingOpen = true
        }
      } else {
        current.awaitingOpen = false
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
    zoomTo,
  }
}
