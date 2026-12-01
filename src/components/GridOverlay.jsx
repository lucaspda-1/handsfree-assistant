/** Overlay semitransparente da grade recursiva (não intercepta o mouse). */

export default function GridOverlay({
  rect,
  zone,
  level,
  selectedIndex,
  progress,
  targets,
  selectedTargetIndex,
}) {
  if (level === 1 && targets?.length) {
    return (
      <div className="grid-overlay grid-overlay--targets" aria-hidden="true">
        {targets.map((target, index) => (
          <div
            key={target.key ?? index}
            className={`target-box ${index === selectedTargetIndex ? 'target-box--active' : ''}`}
            style={{
              left: target.box.left,
              top: target.box.top,
              width: target.box.width,
              height: target.box.height,
            }}
          >
            <span className="target-box__number">{index + 1}</span>
            {index === selectedTargetIndex && progress > 0 && (
              <div className="target-box__progress">
                <div
                  className="target-box__progress-fill"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            )}
          </div>
        ))}
        <div className="grid-overlay__badge grid-overlay__badge--floating">
          NÍVEL 2 · olhe pro item e pisque para clicar · dupla piscada/chacoalhão = cancelar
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
          <span className="grid-cell__number">{index + 1}</span>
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
            ? 'NÍVEL 2 · piscada = clicar · dupla piscada/chacoalhão = cancelar'
            : 'NÍVEL 1 · mova a cabeça e pisque para ampliar'}
      </div>
    </div>
  )
}
