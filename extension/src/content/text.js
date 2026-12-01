/**
 * Edição de texto em campos de sites (busca do Google, formulários...).
 * Sites usam frameworks diversos, então a escrita passa pelo mecanismo mais
 * "nativo" possível (execCommand insertText, que dispara os eventos que o
 * site espera); se não der, cai pro setter nativo + evento input.
 */

export function isEditable(el) {
  if (!el || el.disabled || el.readOnly) return false
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA') return true
  if (el.tagName === 'INPUT') {
    return ['text', 'search', 'url', 'email', 'tel', 'password', 'number', ''].includes(el.type)
  }
  return false
}

export function getText(el) {
  return el.isContentEditable ? el.innerText ?? '' : el.value ?? ''
}

function setNativeValue(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function caretToEnd(el) {
  // preventScroll: digitar não deve fazer a página pular até o campo.
  el.focus({ preventScroll: true })
  if (el.isContentEditable) {
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  } else if (typeof el.setSelectionRange === 'function') {
    try {
      const end = el.value.length
      el.setSelectionRange(end, end)
    } catch {
      // Alguns tipos de input (email, number) não aceitam seleção.
    }
  }
}

/** Substitui todo o conteúdo do campo. */
export function setText(el, value) {
  caretToEnd(el)
  if (el.isContentEditable) {
    document.execCommand('selectAll', false)
    if (value) document.execCommand('insertText', false, value)
    else document.execCommand('delete', false)
    return
  }
  try {
    el.select?.()
    const ok = value ? document.execCommand('insertText', false, value) : document.execCommand('delete', false)
    if (ok && getText(el) === value) return
  } catch {
    // segue pro fallback
  }
  setNativeValue(el, value)
}

/** Acrescenta texto no fim, com espaço quando precisa. */
export function appendText(el, text) {
  const current = getText(el)
  const needsSpace = current && !/\s$/.test(current) && !/^[\s,.;:!?)]/.test(text)
  const insertion = `${needsSpace ? ' ' : ''}${text}`
  caretToEnd(el)
  try {
    if (document.execCommand('insertText', false, insertion)) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, current + insertion)
}

/** Tecla do teclado virtual: insere exatamente o texto, sem espaço extra. */
export function insertText(el, text) {
  caretToEnd(el)
  try {
    if (document.execCommand('insertText', false, text)) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, getText(el) + text)
}

/** ⌫ do teclado virtual: apaga o último caractere. */
export function deleteBackward(el) {
  const before = getText(el)
  caretToEnd(el)
  try {
    document.execCommand('delete', false)
    if (getText(el) !== before || !before) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, before.slice(0, -1))
}

/**
 * "apagar" por voz: remove só a última palavra, apagando de trás pra frente
 * (nada de selecionar tudo e reescrever, que em alguns sites apagava o
 * campo inteiro).
 */
export function deleteLastWord(el) {
  const text = getText(el)
  const keep = text.replace(/\s+$/, '').replace(/\S+$/, '')
  let count = text.length - keep.length
  if (count <= 0) return
  caretToEnd(el)
  try {
    while (count > 0 && document.execCommand('delete', false)) count -= 1
    if (count === 0) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, keep)
}

/**
 * "Enter" no campo: envia o formulário (ex.: busca do Google) ou, se não
 * houver formulário, simula a tecla Enter pro site tratar.
 */
export function submitField(el) {
  const form = el.form || el.closest?.('form')
  if (form) {
    if (typeof form.requestSubmit === 'function') form.requestSubmit()
    else form.submit()
    return
  }
  const init = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }
  el.dispatchEvent(new KeyboardEvent('keydown', init))
  el.dispatchEvent(new KeyboardEvent('keypress', init))
  el.dispatchEvent(new KeyboardEvent('keyup', init))
}
