/** Editor de texto com ditado em tempo real e cópia rápida. */

export default function NotepadPanel({ text, onTextChange, onCopy, onClear, onMic, listening, showMic }) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  return (
    <section className="panel notes-panel" aria-label="Bloco de notas">
      <div className="panel__toolbar">
        <div>
          <h1>Bloco de notas</h1>
          <p>Ao entrar, o campo é focado e o ditado inicia.</p>
        </div>
        <div className="panel__toolbar-actions">
          {showMic && (
            <button className="button button--primary" onClick={onMic}>
              {listening ? 'Parar ditado' : 'Ditar por voz'}
            </button>
          )}
          <button className="button button--ghost" onClick={onCopy} disabled={!text}>
            Copiar
          </button>
          <button className="button button--ghost" onClick={onClear} disabled={!text}>
            Limpar
          </button>
        </div>
      </div>

      <textarea
        id="notes-input"
        className="notes-input"
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        placeholder="Comece a falar, ou escreva com o teclado…"
        spellCheck="false"
      />

      <div className="notes-panel__footer">
        <span>{words} palavra{words === 1 ? '' : 's'}</span>
        <span>{text.length} caracteres</span>
      </div>
    </section>
  )
}
