/**
 * Teclado virtual hands-free: cada tecla é um <button> normal, então o
 * escaneamento de elementos clicáveis do nível 2 (zoom) já detecta e
 * destaca cada uma automaticamente — sem precisar de nenhuma lógica de
 * navegação nova. As teclas ficam agrupadas em blocos (~4 a 6 por linha)
 * pra caber nos quadrantes da grade principal; role a página (inclinando a
 * cabeça) pra alcançar as linhas de baixo.
 */

const ROWS = [
  ['q', 'w', 'e', 'r', 't'],
  ['y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g'],
  ['h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v'],
  ['b', 'n', 'm'],
  ['1', '2', '3', '4', '5'],
  ['6', '7', '8', '9', '0'],
]

const WIDE_KEYS = [
  { key: ' ', label: 'Espaço' },
  { key: 'BACKSPACE', label: '⌫ Apagar' },
  { key: 'ENTER', label: '↵ Confirmar' },
]

export default function VirtualKeyboard({ onKey, onClose }) {
  return (
    <section className="panel keyboard-panel" aria-label="Teclado virtual">
      <div className="panel__toolbar">
        <div>
          <h1>Teclado virtual</h1>
          <p>Olhe pra uma tecla e pisque para digitar no campo focado.</p>
        </div>
        <button className="button button--ghost" onClick={onClose}>
          Fechar teclado
        </button>
      </div>

      <div className="keyboard">
        {ROWS.map((row, index) => (
          <div className="keyboard__row" key={index}>
            {row.map((key) => (
              <button
                key={key}
                type="button"
                className="keyboard__key"
                onClick={() => onKey(key)}
              >
                {key}
              </button>
            ))}
          </div>
        ))}
        <div className="keyboard__row keyboard__row--wide">
          {WIDE_KEYS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="keyboard__key keyboard__key--wide"
              onClick={() => onKey(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
