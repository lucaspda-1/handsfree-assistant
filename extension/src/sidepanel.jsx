import { StrictMode, useCallback, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
// Reaproveita direto os hooks do app: rastreamento facial (MediaPipe) e voz.
import { useFaceTracking } from '../../src/hooks/useFaceTracking'
import { useVoice } from '../../src/hooks/useVoice'

/**
 * ETAPA 1 (teste de viabilidade): o painel lateral consegue abrir a câmera,
 * rodar o MediaPipe e usar o reconhecimento de voz do Chrome? Se sim, as
 * próximas etapas levam o cursor/grade/piscada pra dentro das páginas.
 */
function SidePanel() {
  const [metrics, setMetrics] = useState(null)
  const [transcripts, setTranscripts] = useState([])
  const [interim, setInterim] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const lastUpdate = useRef(0)

  // ~8 atualizações por segundo na tela (o loop roda a 30+ fps).
  const onFrame = useCallback((frame) => {
    const now = performance.now()
    if (now - lastUpdate.current < 120) return
    lastUpdate.current = now
    setMetrics(frame)
  }, [])

  const tracking = useFaceTracking(onFrame)

  const voice = useVoice({
    onTranscript: (text, isFinal) => {
      if (isFinal) {
        setTranscripts((list) => [text, ...list].slice(0, 6))
        setInterim('')
      } else {
        setInterim(text)
      }
    },
    onError: setVoiceError,
  })

  const permissionProblem =
    /NotAllowed|Permission|permiss/i.test(tracking.error) || /Permissão/i.test(voiceError)

  const openPermissionPage = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') })
  }

  const blink = metrics?.blinkScore
  const eyesClosed = Number.isFinite(blink) && blink > 0.5

  return (
    <main className="panel">
      <header>
        <h1>Hands-Free</h1>
        <p className="muted">Etapa 1 · teste de câmera e voz no painel lateral</p>
      </header>

      {permissionProblem && (
        <section className="card card--warn">
          <p>O Chrome ainda não liberou a câmera/microfone para a extensão.</p>
          <button type="button" onClick={openPermissionPage}>
            Abrir página de permissão
          </button>
          <p className="muted">Depois de permitir, volte aqui e clique em “Tentar de novo”.</p>
        </section>
      )}

      <section className="card">
        <h2>Câmera</h2>
        <p>
          Estado: <strong data-status={tracking.status}>{tracking.status}</strong>
          {tracking.error && <span className="error"> — {tracking.error}</span>}
        </p>
        <video ref={tracking.videoRef} className="preview" autoPlay muted playsInline />
        {tracking.status === 'error' && (
          <button type="button" onClick={tracking.retry}>
            Tentar de novo
          </button>
        )}
        <dl className="metrics">
          <dt>Rosto</dt>
          <dd>{metrics?.hasFace ? 'detectado' : '—'}</dd>
          <dt>Yaw (lados)</dt>
          <dd>{metrics?.hasFace ? `${metrics.yawDeg.toFixed(1)}°` : '—'}</dd>
          <dt>Pitch (cima/baixo)</dt>
          <dd>{metrics?.hasFace ? `${metrics.pitchDeg.toFixed(1)}°` : '—'}</dd>
          <dt>Piscada</dt>
          <dd className={eyesClosed ? 'closed' : ''}>
            {Number.isFinite(blink) ? `${blink.toFixed(2)} ${eyesClosed ? '· fechado' : ''}` : '—'}
          </dd>
          <dt>FPS</dt>
          <dd>{metrics?.fps ?? '—'}</dd>
        </dl>
      </section>

      <section className="card">
        <h2>Voz</h2>
        <button
          type="button"
          className={voice.listening ? 'on' : ''}
          onClick={voice.toggle}
        >
          {voice.listening ? '⏹ Parar microfone' : '🎤 Testar microfone'}
        </button>
        {voiceError && <p className="error">{voiceError}</p>}
        {interim && <p className="interim">{interim}…</p>}
        <ul className="transcripts">
          {transcripts.map((text, index) => (
            <li key={`${index}-${text}`}>{text}</li>
          ))}
        </ul>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SidePanel />
  </StrictMode>,
)
