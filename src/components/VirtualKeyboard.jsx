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
    keys: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ' ', 'BACKSPACE', 'CLEAR', 'ENTER'],
  },
]

const KEY_LABELS = { ' ': 'Espaço', BACKSPACE: '⌫', CLEAR: 'Limpar', ENTER: '↵' }

// Teclas que mantêm o zoom aberto depois de selecionadas (data-keep-zoom),
// pra pessoa digitar várias teclas do mesmo grupo seguidas. O ENTER fica de
// fora: confirmar costuma encerrar a digitação, então volta pros grupos.
const CLOSES_ZOOM = new Set(['ENTER'])

/**
 * Prévia do que está sendo digitado. Fica FORA da área ampliada pelo zoom
 * (renderizada pelo App entre a barra superior e a área de trabalho), então
 * continua visível e no mesmo tamanho enquanto a pessoa escolhe uma tecla
 * dentro do zoom. Não é clicável, então não entra no escaneamento de alvos.
 */
export function KeyboardPreview({ label, value, listening = false }) {
  return (
    <div
      className={`keyboard-preview ${listening ? 'keyboard-preview--listening' : ''}`}
      aria-live="polite"
    >
      <span className="keyboard-preview__label">{label}</span>
      {listening && (
        // O texto parcial do ditado já aparece no próprio valor (o App
        // escreve o trecho provisório no campo enquanto a pessoa fala).
        <span className="keyboard-preview__listening">● Ouvindo…</span>
      )}
      <div className="keyboard-preview__text">
        {value ? (
          <span className="keyboard-preview__value">{value}</span>
        ) : (
          <span className="keyboard-preview__placeholder">Nada digitado ainda</span>
        )}
        <span className="keyboard-preview__caret" aria-hidden="true" />
      </div>
    </div>
  )
}

export default function VirtualKeyboard({
  onKey,
  onClose,
  showPreview,
  activeGroup = -1,
  clearPending = false,
  onClearConfirm,
  onClearCancel,
  listening = false,
  onToggleDictation,
}) {
  return (
    <section className="keyboard-panel" aria-label="Teclado virtual">
      <div className="keyboard-panel__header">
        <div>
          <h1>Teclado virtual</h1>
          <p>
            Olhe pro grupo de letras e pisque; o zoom mostra as teclas pra escolher uma.
            Faça "não" com a cabeça pra voltar aos grupos. Ou escolha Ditar e fale.
          </p>
          <p className="keyboard-panel__commands">
            Comandos de voz: “apagar”, “apagar letra”, “apagar tudo”, “desfazer”,
            “vírgula”, “ponto final”, “nova linha”, “parar”.
          </p>
        </div>
        <div className="keyboard-panel__actions">
          {onToggleDictation && (
            <button
              type="button"
              className={`button keyboard-dictate ${listening ? 'keyboard-dictate--on' : ''}`}
              aria-pressed={listening}
              onClick={onToggleDictation}
            >
              {listening ? '⏹ Parar ditado' : '🎤 Ditar'}
            </button>
          )}
          <button type="button" className="button button--ghost" onClick={onClose}>
            Fechar teclado
          </button>
        </div>
      </div>

      <div className="keyboard-grid">
        {GROUPS.map((group) => (
          <div
            className={`keyboard-group ${group.id === activeGroup ? 'keyboard-group--active' : ''}`}
            key={group.id}
          >
            {clearPending && group.keys.includes('CLEAR') ? (
              // Confirmação do LIMPAR no lugar das teclas do próprio grupo:
              // a pessoa continua no mesmo zoom e escolhe com a cabeça +
              // piscada, igual a uma tecla (nada de window.confirm, que não
              // dá pra responder sem as mãos).
              <div className="keyboard-group__keys keyboard-confirm" role="alertdialog" aria-label="Confirmar limpeza">
                <p className="keyboard-confirm__question">Apagar todo o texto?</p>
                <p className="keyboard-confirm__hint">Pisque na opção ou diga “sim” / “não”.</p>
                <button
                  type="button"
                  data-keep-zoom
                  className="keyboard-confirm__button keyboard-confirm__button--danger"
                  onClick={onClearConfirm}
                >
                  Sim, apagar tudo
                </button>
                <button
                  type="button"
                  data-keep-zoom
                  className="keyboard-confirm__button"
                  onClick={onClearCancel}
                >
                  Não, manter
                </button>
              </div>
            ) : (
              <div className="keyboard-group__keys">
                {group.keys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    data-keep-zoom={CLOSES_ZOOM.has(key) ? undefined : ''}
                    className={`keyboard__key ${KEY_LABELS[key] ? 'keyboard__key--wide' : ''} ${
                      key === 'CLEAR' ? 'keyboard__key--danger' : ''
                    }`}
                    onClick={() => onKey(key)}
                  >
                    {KEY_LABELS[key] ?? key}
                  </button>
                ))}
              </div>
            )}
            {showPreview && (
              <div className="keyboard-group__preview" aria-hidden="true">
                <span>
                  {clearPending && group.keys.includes('CLEAR') ? 'Apagar tudo?' : group.label}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
