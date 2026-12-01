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

// Todas as edições abaixo usam execCommand primeiro (o site "vê" uma
// digitação de verdade) e CONFEREM o resultado: execCommand às vezes
// devolve true sem mudar nada (ex.: campo sem foco de verdade), e confiar
// nesse "true" fazia o 2º "apagar" não apagar nada. Se o texto não ficou
// como esperado, usa o setter nativo + evento input.

/** Acrescenta texto no fim, com espaço quando precisa. */
export function appendText(el, text) {
  const current = getText(el)
  const needsSpace = current && !/\s$/.test(current) && !/^[\s,.;:!?)]/.test(text)
  const expected = current + (needsSpace ? ' ' : '') + text
  caretToEnd(el)
  try {
    document.execCommand('insertText', false, expected.slice(current.length))
    if (getText(el) === expected) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, expected)
}

/** Tecla do teclado virtual: insere exatamente o texto, sem espaço extra. */
export function insertText(el, text) {
  const expected = getText(el) + text
  caretToEnd(el)
  try {
    document.execCommand('insertText', false, text)
    if (getText(el) === expected) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, expected)
}

/** Apaga de trás pra frente até o texto ficar igual a `keep`. */
function deleteBackTo(el, keep) {
  let remaining = getText(el).length - keep.length
  if (remaining <= 0) return
  caretToEnd(el)
  try {
    // Limite de segurança: nunca mais tentativas do que caracteres a apagar.
    for (let tries = remaining; tries > 0 && getText(el).length > keep.length; tries -= 1) {
      document.execCommand('delete', false)
    }
    if (getText(el) === keep) return
  } catch {
    // segue pro fallback
  }
  if (!el.isContentEditable) setNativeValue(el, keep)
}

/** ⌫ do teclado virtual / "apagar letra": apaga o último caractere. */
export function deleteBackward(el) {
  const text = getText(el)
  if (text) deleteBackTo(el, text.slice(0, -1))
}

/**
 * "apagar" por voz: remove só a última palavra (e os espaços depois dela),
 * apagando de trás pra frente — nada de selecionar tudo e reescrever, que
 * em alguns sites limpava o campo inteiro. Devolve a palavra apagada.
 */
export function deleteLastWord(el) {
  const text = getText(el)
  const trimmed = text.replace(/\s+$/, '')
  const keep = trimmed.replace(/\S+$/, '')
  const removed = trimmed.slice(keep.length)
  if (text.length > keep.length) deleteBackTo(el, keep)
  return removed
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
