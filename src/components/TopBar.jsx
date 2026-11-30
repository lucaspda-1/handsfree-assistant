import config from '../config/env'

const TABS = [
  { id: 'browser', label: 'Navegador', hint: 'páginas e busca' },
  { id: 'notes', label: 'Bloco de notas', hint: 'ditar textos' },
  { id: 'calc', label: 'Calculadora', hint: 'contas por voz' },
]

export default function TopBar({
  activeTab,
  onTab,
  micActive,
  onMic,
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

      <nav className="topbar__tabs" aria-label="Módulos">
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            className={`tab ${activeTab === tab.id ? 'tab--active' : ''}`}
            onClick={() => onTab(tab.id)}
            title={`${tab.label} — ${tab.hint}`}
          >
            <span className="tab__index">{index + 1}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      <div className="topbar__actions">
        <button
          className={`mic-button ${micActive ? 'mic-button--active' : ''}`}
          onClick={onMic}
          title={`${micActive ? 'Parar escuta' : 'Iniciar ditado'} (opção 4 da barra superior)`}
        >
          <span className="mic-button__index">4</span>
          <span aria-hidden="true" className="mic-button__dot" />
          <span>{micActive ? 'Ouvindo' : 'Falar'}</span>
        </button>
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
