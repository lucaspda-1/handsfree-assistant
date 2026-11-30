import { useEffect, useRef } from 'react'
import config from '../config/env'
import { FACE_OVAL, LEFT_EYE, RIGHT_EYE } from '../utils/faceMath'

const CANVAS_WIDTH = 260
const CANVAS_HEIGHT = 195

const pairs = (ids) => ids.slice(0, -1).map((id, index) => [id, ids[index + 1]])
const CONNECTIONS = [
  ...pairs(FACE_OVAL),
  ...pairs([...LEFT_EYE, LEFT_EYE[0]]),
  ...pairs([...RIGHT_EYE, RIGHT_EYE[0]]),
  [4, 58],
  [1, 4],
]

function drawPanel(canvas, video, metrics) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  ctx.fillStyle = '#06101c'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  if (video?.readyState >= 2) {
    ctx.save()
    ctx.translate(CANVAS_WIDTH, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    ctx.restore()
  }

  const landmarks = metrics?.landmarks
  if (!landmarks?.length) {
    ctx.fillStyle = '#94a3b8'
    ctx.font = '12px system-ui'
    ctx.fillText('Nenhum rosto detectado', 12, 24)
    return
  }

  const point = (id) => ({
    x: (1 - landmarks[id].x) * CANVAS_WIDTH,
    y: landmarks[id].y * CANVAS_HEIGHT,
  })

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)'
  ctx.lineWidth = 1
  for (const [from, to] of CONNECTIONS) {
    if (!landmarks[from] || !landmarks[to]) continue
    const a = point(from)
    const b = point(to)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }

  ctx.fillStyle = '#a3e635'
  for (const id of [...LEFT_EYE, ...RIGHT_EYE, 1, 4]) {
    if (!landmarks[id]) continue
    const p = point(id)
    ctx.beginPath()
    ctx.arc(p.x, p.y, 1.7, 0, Math.PI * 2)
    ctx.fill()
  }
}

const fmt = (value, digits = 2) =>
  Number.isFinite(value) ? value.toFixed(digits).replace('-', '−') : '—'

/** Mini-câmera com landmarks + indicadores em tempo real de EAR e ângulos. */
export default function CalibrationPanel({
  videoRef,
  metricsRef,
  metrics,
  status,
  error,
  onRetry,
  onClose,
}) {
  const canvasRef = useRef(null)

  useEffect(() => {
    let animationFrame = 0
    const loop = () => {
      animationFrame = requestAnimationFrame(loop)
      if (canvasRef.current) {
        drawPanel(canvasRef.current, videoRef.current, metricsRef.current)
      }
    }
    loop()
    return () => cancelAnimationFrame(animationFrame)
  }, [metricsRef, videoRef])

  const earScaleMax = Math.max(
    metrics.earBaseline * 1.4,
    config.BLINK_EAR_THRESHOLD * 2,
    0.4,
  )
  const earPercent = Math.min(100, (metrics.ear / earScaleMax) * 100)
  const thresholdPercent = Math.min(100, (metrics.earThreshold / earScaleMax) * 100)
  const statusLabel = {
    idle: 'Aguardando',
    loading: 'Carregando modelo…',
    ready: 'Rastreando',
    error: 'Erro',
  }[status]

  return (
    <aside className="calibration" aria-label="Painel de calibração">
      <div className="calibration__header">
        <strong>Calibração</strong>
        <span className={`calibration__status calibration__status--${status}`}>
          {statusLabel}
        </span>
        <button className="icon-button" onClick={onClose} title="Ocultar painel">
          ×
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="calibration__canvas"
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
      />

      <div className="calibration__ear">
        <div className="calibration__row">
          <span>EAR</span>
          <strong className={metrics.closed ? 'danger-text' : ''}>
            {fmt(metrics.ear, 3)}
          </strong>
          <span className="calibration__muted">
            limiar {fmt(metrics.earThreshold, 2)}
          </span>
        </div>
        <div className="ear-bar">
          <div className="ear-bar__fill" style={{ width: `${earPercent}%` }} />
          <div
            className="ear-bar__threshold"
            style={{ left: `${thresholdPercent}%` }}
          />
        </div>
        <div className="calibration__row calibration__muted">
          <span>olho E {fmt(metrics.earLeft, 3)}</span>
          <span>olho D {fmt(metrics.earRight, 3)}</span>
          <span>{metrics.closed ? 'FECHADO' : 'ABERTO'}</span>
        </div>
        <div className="calibration__row calibration__muted">
          <span>baseline (olho aberto) {fmt(metrics.earBaseline, 3)}</span>
        </div>
        <div className="calibration__row">
          <span>Score de piscada (MediaPipe)</span>
          <strong className={metrics.closed ? 'danger-text' : ''}>
            {metrics.usingBlinkScore ? fmt(metrics.blinkScore, 2) : 'indisponível'}
          </strong>
          <span className="calibration__muted">
            {metrics.usingBlinkScore
              ? `limiar ${fmt(config.BLINK_SCORE_THRESHOLD, 2)}`
              : 'usando EAR'}
          </span>
        </div>
      </div>

      <div className="calibration__angles">
        <div>
          <span>Yaw</span>
          <strong>{fmt(metrics.yawDeg, 1)}°</strong>
        </div>
        <div>
          <span>Pitch</span>
          <strong>{fmt(metrics.pitchDeg, 1)}°</strong>
        </div>
        <div>
          <span>Roll</span>
          <strong>{fmt(metrics.rollDeg, 1)}°</strong>
        </div>
        <div>
          <span>FPS</span>
          <strong>{metrics.fps || '—'}</strong>
        </div>
      </div>

      <div className="calibration__footer">
        <span>pose: {metrics.poseSource}</span>
        {status === 'error' ? (
          <button className="link-button" onClick={onRetry}>
            Tentar novamente
          </button>
        ) : (
          <span>sens. X/Y: {config.HEAD_SENSITIVITY_X}/{config.HEAD_SENSITIVITY_Y}</span>
        )}
      </div>
      {error && <p className="calibration__error">{error}</p>}
    </aside>
  )
}
