/**
 * Disposição do teclado virtual em 6 grupos — um por quadrante da grade 3x2.
 * Compartilhada pelo app (VirtualKeyboard.jsx) e pela extensão do Chrome
 * (teclado dentro das páginas). As letras são digitadas em minúsculo.
 */
// Todo grupo tem um ⌫ (BACKSPACE): errou uma letra, apaga ali mesmo, sem
// precisar sair do zoom e ir até o grupo dos números.
export const KEYBOARD_GROUPS = [
  { id: 0, label: 'A – E', keys: ['a', 'b', 'c', 'd', 'e', 'BACKSPACE'] },
  { id: 1, label: 'F – J', keys: ['f', 'g', 'h', 'i', 'j', 'BACKSPACE'] },
  { id: 2, label: 'K – O', keys: ['k', 'l', 'm', 'n', 'o', 'BACKSPACE'] },
  { id: 3, label: 'P – T', keys: ['p', 'q', 'r', 's', 't', 'BACKSPACE'] },
  { id: 4, label: 'U – Z', keys: ['u', 'v', 'w', 'x', 'y', 'z', 'BACKSPACE'] },
  {
    id: 5,
    label: 'Números · espaço · apagar · confirmar',
    keys: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ' ', 'BACKSPACE', 'CLEAR', 'ENTER'],
  },
]

export const KEY_LABELS = { ' ': 'Espaço', BACKSPACE: '⌫', CLEAR: 'Limpar', ENTER: '↵' }

// Teclas que fecham o zoom depois de selecionadas; as outras mantêm o zoom
// aberto pra digitar várias seguidas do mesmo grupo.
export const KEYS_THAT_CLOSE_ZOOM = new Set(['ENTER'])
