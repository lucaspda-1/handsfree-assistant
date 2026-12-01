/**
 * Teclado virtual em 2 níveis, igual à navegação por quadrantes do resto do
 * app: no nível 1 (visão geral) cada um dos 6 quadrantes mostra só uma
 * prévia ("A – E") cobrindo as teclas de verdade; a pessoa pisca pra
 * escolher o grupo e o zoom (nível 2, já existente no app) amplia aquele
 * quadrante — a prévia some e as teclas reais (que já estavam ali, só
 * pequenas e cobertas) ficam visíveis e clicáveis, detectadas pelo mesmo
 * escaneamento de elementos clicáveis usado em qualquer outra tela.
 */

// As teclas tipam minúsculo (mais natural pra notas/endereços); o CSS
// (.keyboard__key { text-transform: uppercase }) já exibe maiúsculo.
const GROUPS = [
  { id: 0, label: 'A – E', keys: ['a', 'b', 'c', 'd', 'e'] },
  { id: 1, label: 'F – J', keys: ['f', 'g', 'h', 'i', 'j'] },
  { id: 2, label: 'K – O', keys: ['k', 'l', 'm', 'n', 'o'] },
  { id: 3, label: 'P – T', keys: ['p', 'q', 'r', 's', 't'] },
  { id: 4, label: 'U – Z', keys: ['u', 'v', 'w', 'x', 'y', 'z'] },
  {
    id: 5,
    label: 'Números · espaço · apagar · confirmar',
    keys: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ' ', 'BACKSPACE', 'ENTER'],
  },
]

const KEY_LABELS = { ' ': 'Espaço', BACKSPACE: '⌫', ENTER: '↵' }

export default function VirtualKeyboard({ onKey, onClose, showPreview, activeGroup = -1 }) {
  return (
    <section className="keyboard-panel" aria-label="Teclado virtual">
      <div className="keyboard-panel__header">
        <div>
          <h1>Teclado virtual</h1>
          <p>Olhe pro grupo de letras e pisque; o zoom mostra as teclas pra escolher uma.</p>
        </div>
        <button className="button button--ghost" onClick={onClose}>
          Fechar teclado
        </button>
      </div>

      <div className="keyboard-grid">
        {GROUPS.map((group) => (
          <div
            className={`keyboard-group ${group.id === activeGroup ? 'keyboard-group--active' : ''}`}
            key={group.id}
          >
            <div className="keyboard-group__keys">
              {group.keys.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`keyboard__key ${KEY_LABELS[key] ? 'keyboard__key--wide' : ''}`}
                  onClick={() => onKey(key)}
                >
                  {KEY_LABELS[key] ?? key}
                </button>
              ))}
            </div>
            {showPreview && (
              <div className="keyboard-group__preview" aria-hidden="true">
                <span>{group.label}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
