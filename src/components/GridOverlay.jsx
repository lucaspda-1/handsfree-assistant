/** Overlay semitransparente da grade recursiva (não intercepta o mouse). */

export default function GridOverlay({ rect, zone, level, selectedIndex, progress }) {
  if (!rect) return null
  const rows = zone === 'topbar' ? 1 : 2
  const total = rows * 3

  return (
    <div
      className={`grid-overlay ${level === 1 ? 'grid-overlay--zoom' : ''}`}
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        gridTemplateColumns: 'repeat(3, 1fr)',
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
          ? 'BARRA SUPERIOR · piscada para escolher aba'
          : level === 1
            ? 'NÍVEL 2 · piscada = clicar · dupla piscada/chacoalhão = cancelar'
            : 'NÍVEL 1 · mova a cabeça e pisque para ampliar'}
      </div>
    </div>
  )
}
