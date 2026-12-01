import config from '../config/env'

/** Faixa inferior com estado do sistema e atalhos de recuperação. */

export default function StatusBar({
  view,
  trackingStatus,
  listening,
  voiceError,
  toast,
  onCancel,
  onTogglePanel,
  onToggleKeyboard,
  keyboardVisible,
}) {
  const metrics = view.displayMetrics
  const cell = view.selectedIndex + 1
  const info = voiceError || toast || (listening ? 'Microfone ativo — fale agora' : 'Pronto para interação')

  return (
    <footer className="statusbar">
      <span className={`statusbar__dot statusbar__dot--${trackingStatus}`} />
      <span>
        {view.zone === 'topbar'
          ? `Barra superior · opção ${cell}`
          : view.level === 1
            ? `Zoom · subquadrante ${cell}`
            : `Quadrante ${cell}`}
      </span>
      <span className="statusbar__sep">|</span>
      <span>EAR {metrics.ear.toFixed(3)}</span>
      <span className="statusbar__sep">|</span>
      <span>
        yaw {metrics.yawDeg.toFixed(0)}° · pitch {metrics.pitchDeg.toFixed(0)}°
      </span>
      <span className="statusbar__sep">|</span>
      <span>{config.VOICE_ENGINE}</span>
      <span className="statusbar__spacer" />
      <span className={voiceError ? 'danger-text' : ''}>{info}</span>
      {view.level === 1 && (
        <button className="link-button" onClick={onCancel}>
          Cancelar zoom
        </button>
      )}
      <button className="link-button" onClick={onToggleKeyboard}>
        {keyboardVisible ? 'Fechar teclado' : 'Teclado'}
      </button>
      <button className="link-button" onClick={onTogglePanel}>
        Calibração
      </button>
    </footer>
  )
}
