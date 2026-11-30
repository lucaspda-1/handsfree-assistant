/** Calculadora com botões grandes e entrada de expressões em português. */

const KEYS = [
  ['7', '8', '9', '÷', 'C'],
  ['4', '5', '6', '×', '⌫'],
  ['1', '2', '3', '−', '('],
  ['0', '.', '=', '+', ')'],
]

export default function CalculatorPanel({
  expression,
  result,
  onKey,
  onEvaluate,
  onClear,
  onBackspace,
  onMic,
  listening,
  showMic,
}) {
  const handleKey = (key) => {
    if (key === 'C') return onClear()
    if (key === '⌫') return onBackspace()
    if (key === '=') return onEvaluate()
    onKey(key)
  }

  return (
    <section className="panel calculator-panel" aria-label="Calculadora">
      <div className="panel__toolbar">
        <div>
          <h1>Calculadora</h1>
          <p>Exemplo por voz: “vinte e cinco vezes quatro”.</p>
        </div>
        {showMic && (
          <button className="button button--primary" onClick={onMic}>
            {listening ? 'Parar ditado' : 'Falar conta'}
          </button>
        )}
      </div>

      <div className="calculator">
        <div className="calculator__display">
          <input
            id="calc-input"
            value={expression}
            onChange={(event) => onKey(event.target.value, true)}
            placeholder="0"
            inputMode="text"
            spellCheck="false"
            aria-label="Expressão"
          />
          <output aria-live="polite">= {result}</output>
        </div>

        <div className="calculator__keys">
          {KEYS.flat().map((key) => (
            <button
              key={key}
              className={`calc-key ${key === '=' ? 'calc-key--equals' : ''} ${
                ['C', '⌫'].includes(key) ? 'calc-key--utility' : ''
              }`}
              onClick={() => handleKey(key)}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
