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

  // Layout horizontal e grande: a calculadora ocupa a área de trabalho
  // inteira e a cabeça mira direto nas teclas (modo direto, sem quadrantes
  // nem zoom — ver App.jsx). Quanto maiores as teclas, mais fácil acertar.
  // O microfone fica no botão "Trocar para microfone" do topo.
  return (
    <section className="panel calculator-panel" aria-label="Calculadora">
      <div className="calculator">
        <div className="calculator__display">
          <div className="calculator__title">
            <h1>Calculadora</h1>
            <p>Fale a conta (“vinte e cinco vezes dez”, “mais cinco”, “igual”) ou aponte e pisque.</p>
          </div>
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
              type="button"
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
