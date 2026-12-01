/** Overlay semitransparente da grade recursiva (não intercepta o mouse). */

export default function GridOverlay({
  rect,
  zone,
  level,
  selectedIndex,
  progress,
  targets,
  selectedTargetIndex,
  direct = false,
}) {
  // Alvos reais: no zoom (nível 2) ou no modo direto (calculadora, nível 1
  // sem quadrantes).
  if ((level === 1 || direct) && targets?.length) {
    // O destaque do alvo selecionado é aplicado direto no elemento real
    // (classe hf-target-active, via App.jsx) — aqui só desenhamos a barra
    // de progresso da piscada, encostada embaixo dele.
    const active = selectedTargetIndex >= 0 ? targets[selectedTargetIndex] : null
    return (
      <div className="grid-overlay grid-overlay--targets" aria-hidden="true">
        {active && progress > 0 && (
          <div
            className="target-progress"
            style={{
              left: active.box.left,
              top: active.box.top + active.box.height + 6,
              width: active.box.width,
            }}
          >
            <div
              className="target-progress__fill"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        )}
        <div className="grid-overlay__badge grid-overlay__badge--floating">
          {direct
            ? 'Aponte a cabeça para a tecla e pisque para apertar'
            : 'NÍVEL 2 · olhe pro item e pisque para clicar · chacoalhão = cancelar'}
        </div>
      </div>
    )
  }

  if (!rect) return null
  const isScrollZone = zone !== 'content'
  const rows = isScrollZone ? 1 : 2
  const columns = isScrollZone ? 1 : 3
  const total = rows * columns

  return (
    <div
      className={`grid-overlay ${level === 1 ? 'grid-overlay--zoom' : ''}`}
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
      }}
      aria-hidden="true"
    >
      {Array.from({ length: total }, (_, index) => (
        <div
          key={index}
          className={`grid-cell ${index === selectedIndex ? 'grid-cell--active' : ''}`}
        >
          {index === selectedIndex && (
            <>
              <div className="grid-cell__progress">
                <div
                  className="grid-cell__progress-fill"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              {progress > 0 && (
                <span className="grid-cell__hint">segure a piscada…</span>
              )}
            </>
          )}
        </div>
      ))}
      <div className="grid-overlay__badge">
        {zone === 'topbar'
          ? 'INCLINE A CABEÇA PARA CIMA PARA ROLAR'
          : zone === 'bottombar'
            ? 'INCLINE A CABEÇA PARA BAIXO PARA ROLAR'
          : level === 1
            ? 'NÍVEL 2 · piscada = clicar · chacoalhão = cancelar'
            : 'NÍVEL 1 · mova a cabeça e pisque para ampliar'}
      </div>
    </div>
  )
}
