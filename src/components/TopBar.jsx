import config from '../config/env'

export default function TopBar({
  scrollUpRef,
  onScrollUp,
  micActive,
  onMic,
  showMic,
  trackingStatus,
  onTogglePanel,
  panelVisible,
}) {
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="topbar__logo">◉</span>
        <div>
          <strong>Hands-Free</strong>
          <small>assistente acessível</small>
        </div>
      </div>

      <div className="topbar__scroll">
        <button
          type="button"
          ref={scrollUpRef}
          className="topbar__scroll-up"
          aria-label="Rolar conteúdo para cima"
          title="Rolar para cima"
          onClick={onScrollUp}
        >
          ↑
        </button>
      </div>

      <div className="topbar__actions">
        {showMic && (
          <button
            className={`mic-button ${micActive ? 'mic-button--active' : ''}`}
            onClick={onMic}
            title={micActive ? 'Parar escuta' : 'Iniciar ditado'}
          >
            <span aria-hidden="true" className="mic-button__dot" />
            <span>{micActive ? 'Ouvindo' : 'Falar'}</span>
          </button>
        )}
        <button
          className={`icon-button ${panelVisible ? 'icon-button--active' : ''}`}
          onClick={onTogglePanel}
          title="Mostrar/ocultar painel de calibração"
        >
          ⚙
        </button>
        <span
          className={`camera-pill camera-pill--${trackingStatus}`}
          title="Estado do rastreamento facial"
        >
          câmera {trackingStatus === 'ready' ? 'ok' : trackingStatus}
        </span>
        <span className="engine-pill">{config.VOICE_ENGINE}</span>
      </div>
    </header>
  )
}
