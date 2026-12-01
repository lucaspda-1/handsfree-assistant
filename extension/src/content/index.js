/**
 * Script injetado em cada página. Recebe do painel lateral a pose da cabeça
 * (frames) e as falas, roda o MESMO motor mãos-livres do app
 * (src/core/handsFreeEngine.js) e age sobre a página real: destaca e clica
 * links/botões, rola, escreve o ditado no campo focado (ex.: busca do Google).
 *
 * A câmera, o MediaPipe e a voz ficam no painel lateral; aqui só chega o
 * necessário (yaw/pitch/piscada), nunca a imagem.
 */
import { createHandsFreeEngine } from '../../../src/core/handsFreeEngine'
import {
  applySpokenPunctuation,
  matchCalcCommand,
  matchConfirmation,
  matchVoiceCommand,
  normalizeSpeech,
  speechToMath,
} from '../../../src/utils/speech'
import {
  endsWithOperator,
  evaluateExpression,
  formatResult,
  mathBackspace,
  mathRemoveLastToken,
  prettyMath,
} from '../../../src/utils/math'
import { KEY_LABELS, KEYBOARD_GROUPS, KEYS_THAT_CLOSE_ZOOM } from '../../../src/config/keyboardLayout'
import styles from './overlay.css?raw'
import { pickTarget, refreshTargets, scanTargets, targetsFromElements } from './targets'
import {
  appendText,
  deleteBackward,
  deleteLastWord,
  getText,
  insertText,
  isEditable,
  setText,
  submitField,
} from './text'

const escapeHtml = (text) =>
  String(text).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])

// Teclado dentro da página: os 6 grupos ocupam exatamente os 6 quadrantes da
// grade (mesma disposição do app, src/config/keyboardLayout.js). Pisca no
// grupo -> as teclas viram alvos -> o zoom fica aberto enquanto digita.
// Calculadora em tela própria, por cima da página: mesmas teclas e mesmas
// funções de cálculo/fala do app. Mira DIRETA nas teclas (sem quadrantes nem
// zoom), como a calculadora do app — as teclas são grandes o bastante.
const CALC_KEYS = [
  ['7', '8', '9', '÷', 'C'],
  ['4', '5', '6', '×', '⌫'],
  ['1', '2', '3', '−', '('],
  ['0', ',', '=', '+', ')'],
]
const CALC_HTML = `
  <div class="calc" hidden>
    <div class="calc__header">
      <div class="calc__title">
        <strong>Calculadora</strong>
        <span>Fale a conta (“vinte e cinco vezes dez”, “mais cinco”, “igual”) ou aponte e pisque.</span>
      </div>
      <div class="calc__display">
        <span class="calc__expression">0</span>
        <span class="calc__result">= 0</span>
      </div>
      <button type="button" class="calc__close" data-action="calcClose">✕ Fechar</button>
    </div>
    <div class="calc__keys">
      ${CALC_KEYS.flat()
        .map(
          (key) =>
            `<button type="button" class="calc-key ${key === '=' ? 'calc-key--equals' : ''} ${['C', '⌫'].includes(key) ? 'calc-key--utility' : ''}" data-action="calcKey" data-key="${key}">${key}</button>`,
        )
        .join('')}
    </div>
  </div>`

const KEYBOARD_HTML = `
  <div class="keyboard" hidden>
    ${KEYBOARD_GROUPS.map(
      (group) => `
      <div class="kb-group" data-group="${group.id}">
        <div class="kb-group__label">${escapeHtml(group.label)}</div>
        <div class="kb-group__keys">
          ${group.id === 0 ? '<button type="button" class="kb-key kb-key--wide kb-key--accent" data-action="dictate">🎤 Ditar</button>' : ''}
          ${group.id === 2 ? '<button type="button" class="kb-key kb-key--wide" data-action="closeKeyboard">✕ Fechar</button>' : ''}
          ${group.keys
            .map(
              (key) =>
                `<button type="button" class="kb-key ${KEY_LABELS[key] ? 'kb-key--wide' : ''} ${key === 'CLEAR' ? 'kb-key--danger' : ''}" data-action="key" data-key="${key === ' ' ? 'SPACE' : escapeHtml(key)}">${escapeHtml(KEY_LABELS[key] ?? key)}</button>`,
            )
            .join('')}
        </div>
      </div>`,
    ).join('')}
    <div class="kb-preview" aria-live="polite">
      <span class="kb-preview__label">Digitando</span>
      <span class="kb-preview__text"></span><span class="kb-preview__caret"></span>
    </div>
  </div>`

// Pode ser injetado de novo (pelo painel, em abas abertas antes da
// instalação); o mundo isolado da extensão é o mesmo, então a flag segura.
if (!window.__handsFreeLoaded) {
  window.__handsFreeLoaded = true
  main()
}

function main() {
  // ------------------------------------------------------------------ camada
  const host = document.createElement('div')
  host.id = 'handsfree-extension-root'
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `
    <style>${styles}</style>
    <div class="layer" hidden>
      ${KEYBOARD_HTML}
      ${CALC_HTML}
      <div class="grid">${'<div class="cell"></div>'.repeat(6)}</div>
      <div class="quadrant" hidden></div>
      <div class="target" hidden></div>
      <div class="target-progress" hidden><div></div></div>
      <div class="toolbar" role="toolbar" aria-label="Hands-Free">
        <button type="button" data-action="mic">🎤 Microfone</button>
        <button type="button" data-action="back">← Voltar</button>
        <button type="button" data-action="newTab">＋ Nova aba</button>
        <button type="button" data-action="nextTab">⇥ Próxima aba</button>
        <button type="button" data-action="calcOpen">🧮 Calculadora</button>
      </div>
      <div class="caption" hidden></div>
      <div class="toast" hidden></div>
      <div class="badge" hidden></div>
      <div class="confirm" hidden>
        <div class="confirm__box" role="alertdialog" aria-label="Confirmar">
          <p class="confirm__question">Apagar todo o texto do campo?</p>
          <p class="confirm__hint">Aponte e pisque, ou diga “sim” / “não”.</p>
          <div class="confirm__buttons">
            <button type="button" class="danger" data-action="confirmYes">Sim, apagar</button>
            <button type="button" data-action="confirmNo">Não, manter</button>
          </div>
        </div>
      </div>
    </div>`
  document.documentElement.appendChild(host)

  // Em tela cheia (ex.: vídeo do YouTube) só o elemento em tela cheia é
  // desenhado: a camada vai junto pra dentro dele, pra grade e os avisos
  // continuarem visíveis. Na saída, volta pro documento.
  document.addEventListener('fullscreenchange', () => {
    const fullscreen = document.fullscreenElement
    const parent =
      fullscreen && !(fullscreen instanceof HTMLVideoElement) ? fullscreen : document.documentElement
    if (host.parentNode !== parent) parent.appendChild(host)
  })

  const $ = (selector) => shadow.querySelector(selector)
  const ui = {
    layer: $('.layer'),
    grid: $('.grid'),
    cells: [...shadow.querySelectorAll('.cell')],
    quadrant: $('.quadrant'),
    target: $('.target'),
    targetProgress: $('.target-progress'),
    keyboard: $('.keyboard'),
    keyboardGroups: [...shadow.querySelectorAll('.kb-group')],
    keyboardText: $('.kb-preview__text'),
    dictateButton: $('[data-action="dictate"]'),
    toolbar: $('.toolbar'),
    micButton: $('[data-action="mic"]'),
    caption: $('.caption'),
    toast: $('.toast'),
    badge: $('.badge'),
    confirm: $('.confirm'),
    calc: $('.calc'),
    calcExpression: $('.calc__expression'),
    calcResult: $('.calc__result'),
  }
  const toolbarButtons = () => [...ui.toolbar.querySelectorAll('button')]
  const confirmButtons = () => [...ui.confirm.querySelectorAll('button')]
  const keyboardButtons = () => [...ui.keyboard.querySelectorAll('button')]
  const calcButtons = () => [...ui.calc.querySelectorAll('button')]

  // ------------------------------------------------------------------ estado
  let port = null
  let lastFrameAt = 0
  let micOn = false
  let confirmOpen = false
  let keyboardOpen = false
  let keyboardField = null
  let keyboardZoomed = false
  let calcOpen = false
  let calcExpression = ''
  let calcResult = '0'
  let zoomTargets = []
  let selectedEl = null
  let lastField = null
  let previousLevel = 0
  let targetsDirty = false
  let lastRefreshAt = 0
  const undoStack = [] // { el, value }
  const view = { level: 0, zone: 'content', zoomRect: null, selectedIndex: 0, progress: 0, pointer: { x: 0.5, y: 0.5 }, hasFace: false }

  // Último campo de texto em que a pessoa entrou (o foco pode ir pra barra
  // da extensão depois, mas o ditado continua indo pro campo).
  document.addEventListener(
    'focusin',
    (event) => {
      const el = event.composedPath?.()[0] ?? event.target
      if (isEditable(el)) lastField = el
    },
    true,
  )
  addEventListener('scroll', () => { targetsDirty = true }, { passive: true, capture: true })
  addEventListener('resize', () => { targetsDirty = true })

  // Sites como o Google às vezes RECRIAM a caixa de texto depois de uma
  // edição; a referência antiga sai da página e os comandos seguintes
  // ("apagar" de novo) não achavam campo. Procura a substituta pelo id/nome.
  const findReplacement = (old) => {
    if (!old) return null
    const byId = old.id ? document.getElementById(old.id) : null
    if (isEditable(byId)) return byId
    if (old.name) {
      const byName = document.querySelector(`${old.tagName.toLowerCase()}[name="${CSS.escape(old.name)}"]`)
      if (isEditable(byName)) return byName
    }
    return null
  }
  const currentField = () => {
    const active = document.activeElement
    if (isEditable(active)) return active
    if (lastField?.isConnected) return lastField
    const replacement = findReplacement(lastField)
    if (replacement) lastField = replacement
    return replacement
  }

  // ------------------------------------------------------------------ avisos
  let toastTimer = 0
  function toast(message) {
    ui.toast.textContent = message
    ui.toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { ui.toast.hidden = true }, 3200)
  }
  function caption(text) {
    ui.caption.textContent = text ? `🎤 ${text}…` : ''
    ui.caption.hidden = !text
  }

  const send = (message) => {
    try {
      port?.postMessage(message)
    } catch {
      // painel fechado/recarregado; reconecta sozinho
    }
  }

  // ------------------------------------------------------------------ ações
  function scrollPage(direction) {
    let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
    while (el && el !== document.body && el !== document.documentElement) {
      const overflow = getComputedStyle(el).overflowY
      if (/(auto|scroll)/.test(overflow) && el.scrollHeight > el.clientHeight + 10) break
      el = el.parentElement
    }
    const scroller =
      el && el !== document.body && el !== document.documentElement
        ? el
        : document.scrollingElement || document.documentElement
    scroller.scrollBy({ top: direction * innerHeight * 0.75, behavior: 'smooth' })
  }

  /** Ação de um botão da camada. Devolve true pra continuar no zoom. */
  function runToolbarAction(action, el) {
    switch (action) {
      case 'key':
        return typeKey(el?.dataset.key)
      case 'dictate':
        send({ type: 'toggleMic' })
        break
      case 'closeKeyboard':
        closeKeyboard()
        break
      case 'mic':
        send({ type: 'toggleMic' })
        break
      case 'back':
        send({ type: 'tab', action: 'back' })
        break
      case 'newTab':
      case 'nextTab':
        send({ type: 'tab', action })
        break
      case 'confirmYes':
        confirmClear()
        break
      case 'calcOpen':
        openCalc()
        break
      case 'calcClose':
        closeCalc()
        break
      case 'calcKey':
        pressCalcKey(el?.dataset.key)
        break
      case 'confirmNo':
        closeConfirm('Texto mantido.')
        break
      default:
        break
    }
    return false
  }
  // Mouse também funciona nos botões da barra/teclado/confirmação.
  shadow.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-action]')
    if (button) runToolbarAction(button.dataset.action, button)
  })
  // Clicar numa tecla com o mouse não deve tirar o foco do campo da página.
  shadow.addEventListener('mousedown', (event) => {
    if (event.target.closest?.('.keyboard button')) event.preventDefault()
  })

  // ---------------------------------------------------------- calculadora
  // Mesma lógica da calculadora do app: conta guardada na forma de exibição
  // ("25 × 10"); com operador no fim, mostra o resultado da parte completa.
  function setCalcExpression(next) {
    calcExpression = prettyMath(next)
    const complete = calcExpression.replace(/[\s×÷+−^(]+$/, '')
    if (!complete) calcResult = '0'
    else {
      try {
        calcResult = formatResult(evaluateExpression(complete))
      } catch {
        calcResult = '—'
      }
    }
    ui.calcExpression.textContent = calcExpression || '0'
    ui.calcResult.textContent = `= ${calcResult}`
  }
  function openCalc() {
    if (keyboardOpen) closeKeyboard()
    if (engine.state.level === 1) {
      suppressCancelToast = true
      engine.cancelZoom()
    }
    calcOpen = true
    ui.calc.hidden = false
    ui.toolbar.hidden = true
    setCalcExpression(calcExpression)
    scheduleRender()
  }
  function closeCalc() {
    calcOpen = false
    ui.calc.hidden = true
    ui.toolbar.hidden = false
    scheduleRender()
  }
  function pressCalcKey(key) {
    if (key === 'C') setCalcExpression('')
    else if (key === '⌫') setCalcExpression(mathBackspace(calcExpression))
    else if (key === '=') toast(`= ${calcResult}`)
    else setCalcExpression(`${calcExpression}${key}`)
  }
  /** Fala com a calculadora aberta. Sempre trata (nunca vira texto solto). */
  function handleCalcSpeech(text) {
    if (/^(fechar|fecha|sair da) calculadora$/.test(normalizeSpeech(text).replace(/[.,!?]+/g, ''))) {
      closeCalc()
      return
    }
    if (matchCalcCommand(text) === 'EQUALS') {
      toast(`= ${calcResult}`)
      return
    }
    const command = matchVoiceCommand(text)
    switch (command?.type) {
      case 'CLEAR_ALL':
        setCalcExpression('')
        toast('Calculadora zerada.')
        return
      case 'DELETE_WORD':
        setCalcExpression(mathRemoveLastToken(calcExpression))
        return
      case 'DELETE_CHAR':
        setCalcExpression(mathBackspace(calcExpression))
        return
      case 'CANCEL':
        closeCalc()
        return
      case 'CONFIRM':
        toast(`= ${calcResult}`)
        return
      default:
        break
    }
    const math = speechToMath(text)
    if (!math) {
      toast(`Não entendi a conta: “${text}”`)
      return
    }
    // "mais cinco" continua; número depois de operador completa; outra conta
    // falada começa do zero.
    const continues = /^[+\-*/^%)]/.test(math) || (calcExpression && endsWithOperator(calcExpression))
    setCalcExpression(continues ? `${calcExpression} ${math}` : math)
  }

  // ------------------------------------------------------------- teclado
  function openKeyboard(field) {
    if (calcOpen) closeCalc()
    keyboardField = field
    lastField = field
    keyboardOpen = true
    ui.keyboard.hidden = false
    ui.toolbar.hidden = true
    scheduleRender()
  }
  function closeKeyboard() {
    keyboardOpen = false
    keyboardField = null
    setKeyboardZoom(-1)
    ui.keyboard.hidden = true
    ui.toolbar.hidden = false
    if (engine.state.level === 1) {
      suppressCancelToast = true
      engine.cancelZoom()
    }
    scheduleRender()
  }
  // "Esquema do app": no zoom, só o grupo escolhido aparece, ocupando a tela
  // inteira com teclas grandes. A mira continua restrita ao quadrante (é
  // assim que o motor funciona), então a posição de cada tecla ampliada é
  // convertida de volta pra dentro do quadrante — mesma conta do zoom do app.
  function setKeyboardZoom(groupIndex) {
    keyboardZoomed = groupIndex >= 0
    ui.keyboard.classList.toggle('kb--zoomed', keyboardZoomed)
    ui.keyboardGroups.forEach((group, index) => {
      group.classList.toggle('kb-group--zoomed', index === groupIndex)
    })
  }
  function keyboardZoomTargets(rect, groupIndex) {
    const buttons = [...ui.keyboardGroups[groupIndex].querySelectorAll('button')]
    return targetsFromElements(buttons).map((target) => ({
      ...target,
      fracX: rect.x + target.fracX * rect.w,
      fracY: rect.y + target.fracY * rect.h,
    }))
  }

  /** Tecla do teclado da página. Devolve true pra manter o zoom do grupo. */
  function typeKey(key) {
    if (keyboardField && !keyboardField.isConnected) keyboardField = findReplacement(keyboardField)
    const field = keyboardField ?? currentField()
    if (!field) {
      toast('O campo de texto não está mais na página.')
      closeKeyboard()
      return false
    }
    if (key === 'CLEAR') {
      openConfirm()
      return false
    }
    if (key === 'ENTER') {
      closeKeyboard()
      submitField(field)
      return false
    }
    pushUndo(field)
    if (key === 'BACKSPACE') deleteBackward(field)
    else insertText(field, key === 'SPACE' ? ' ' : key)
    scheduleRender()
    return !KEYS_THAT_CLOSE_ZOOM.has(key)
  }

  /** Clica/ativa um alvo. Devolve true pra continuar no zoom. */
  function activate(el) {
    if (shadow.contains(el)) return runToolbarAction(el.dataset.action, el)
    el.focus?.({ preventScroll: true })
    if (isEditable(el)) {
      // Campo de texto escolhido: abre o teclado e liga o microfone, pra
      // poder digitar pelas teclas ou falar.
      openKeyboard(el)
      if (!micOn) send({ type: 'micOn' })
      return false
    }
    el.click?.()
    return false
  }

  function pushUndo(field) {
    undoStack.push({ el: field, value: getText(field) })
    if (undoStack.length > 50) undoStack.shift()
  }

  function openConfirm() {
    const field = currentField()
    if (!field) {
      toast('Nenhum campo de texto selecionado.')
      return
    }
    lastField = field
    if (engine.state.level === 1) {
      suppressCancelToast = true
      engine.cancelZoom()
    }
    confirmOpen = true
    ui.confirm.hidden = false
    scheduleRender()
  }
  function closeConfirm(message) {
    confirmOpen = false
    ui.confirm.hidden = true
    if (message) toast(message)
    scheduleRender()
  }
  function confirmClear() {
    const field = lastField?.isConnected ? lastField : currentField()
    if (field) {
      pushUndo(field)
      setText(field, '')
    }
    closeConfirm('Texto apagado. Diga “desfazer” se foi engano.')
  }

  /** Comandos de voz que agem na página. Retorna true se tratou. */
  function runCommand(type) {
    const field = currentField()
    switch (type) {
      case 'SCROLL_DOWN':
        scrollPage(1)
        return true
      case 'SCROLL_UP':
        scrollPage(-1)
        return true
      case 'BACK':
        history.back()
        return true
      case 'FORWARD':
        history.forward()
        return true
      case 'CANCEL':
        if (confirmOpen) closeConfirm('Texto mantido.')
        else engine.cancelZoom()
        return true
      case 'CONFIRM':
        if (field) submitField(field)
        else toast('Nenhum campo selecionado para enviar.')
        return true
      case 'DELETE_WORD':
      case 'DELETE_CHAR':
        if (!field) {
          toast('Nenhum campo de texto selecionado.')
          return true
        }
        pushUndo(field)
        if (type === 'DELETE_WORD') {
          const removed = deleteLastWord(field)
          toast(removed ? `Apagado: “${removed}”` : 'Não há nada para apagar.')
        } else {
          deleteBackward(field)
        }
        return true
      case 'CLEAR_ALL':
        openConfirm()
        return true
      case 'UNDO': {
        if (!field) {
          toast('Nenhum campo de texto selecionado.')
          return true
        }
        for (let i = undoStack.length - 1; i >= 0; i -= 1) {
          if (undoStack[i].el === field) {
            const [entry] = undoStack.splice(i, 1)
            setText(field, entry.value)
            toast('Desfeito.')
            return true
          }
        }
        toast('Nada para desfazer.')
        return true
      }
      case 'KEYBOARD_OPEN':
        if (field) openKeyboard(field)
        else toast('Selecione um campo de texto primeiro.')
        return true
      case 'KEYBOARD_CLOSE':
        closeKeyboard()
        return true
      case 'TAB_CALC':
        openCalc()
        return true
      case 'TAB_BROWSER':
      case 'TAB_NOTES':
      case 'TO_TOPBAR':
        toast('Esse comando é do app Hands-Free, não do navegador.')
        return true
      default:
        return false
    }
  }

  function handleTranscript(text, isFinal) {
    if (!isFinal) {
      caption(text)
      return
    }
    caption('')
    if (calcOpen && !confirmOpen) {
      handleCalcSpeech(text)
      return
    }
    if (confirmOpen) {
      const answer = matchConfirmation(text)
      if (answer === 'yes') return confirmClear()
      if (answer === 'no') return closeConfirm('Texto mantido.')
    }
    const command = matchVoiceCommand(text)
    if (command && runCommand(command.type)) return

    const field = currentField()
    if (!field) {
      toast(`Selecione um campo de texto, ou diga “pesquisar ${text}”.`)
      return
    }
    pushUndo(field)
    appendText(field, applySpokenPunctuation(text))
  }

  // ------------------------------------------------------------------ motor
  let suppressCancelToast = false
  const engine = createHandsFreeEngine({
    getCallbacks: () => ({
      directMode: confirmOpen || calcOpen,
      onActivate: (point) => {
        const targets = confirmOpen
          ? targetsFromElements(confirmButtons())
          : calcOpen
            ? targetsFromElements(calcButtons())
            : zoomTargets
        const target =
          targets.find((candidate) => candidate.el === selectedEl) ?? pickTarget(targets, point, null)
        return target ? activate(target.el) : false
      },
      onCancel: () => {
        if (!suppressCancelToast) toast('Zoom cancelado.')
        suppressCancelToast = false
      },
      onScrollControl: (direction) => {
        if (!calcOpen) scrollPage(direction === 'up' ? -1 : 1)
      },
    }),
    emit: (patch) => {
      Object.assign(view, patch)
      scheduleRender()
    },
  })

  // ------------------------------------------------------------------ desenho
  let renderQueued = false
  function scheduleRender() {
    if (renderQueued) return
    renderQueued = true
    requestAnimationFrame(render)
  }

  const place = (el, box) => {
    el.style.left = `${box.left}px`
    el.style.top = `${box.top}px`
    el.style.width = `${box.width}px`
    el.style.height = `${box.height}px`
  }

  function render() {
    renderQueued = false
    const active = port && performance.now() - lastFrameAt < 1500
    ui.layer.hidden = !active
    if (!active) return

    // Entrou no zoom: escaneia os alvos reais do quadrante (+ barra).
    if (view.level === 1 && previousLevel !== 1 && view.zoomRect) {
      if (keyboardOpen) {
        const r = view.zoomRect
        const groupIndex = Math.round(r.x * 3) + Math.round(r.y * 2) * 3
        setKeyboardZoom(groupIndex)
        zoomTargets = keyboardZoomTargets(r, groupIndex)
      } else {
        zoomTargets = scanTargets(view.zoomRect, toolbarButtons())
      }
      if (!zoomTargets.length) {
        suppressCancelToast = true
        engine.cancelZoom()
        toast('Nada clicável neste quadrante.')
      }
    } else if (view.level !== 1) {
      zoomTargets = []
      if (keyboardZoomed) setKeyboardZoom(-1)
    }
    previousLevel = view.level

    // A página rola/muda: atualiza as caixas dos alvos de tempos em tempos.
    const now = performance.now()
    if (zoomTargets.length && !keyboardZoomed && (targetsDirty || now - lastRefreshAt > 300)) {
      zoomTargets = refreshTargets(zoomTargets)
      targetsDirty = false
      lastRefreshAt = now
    }

    const inContent = view.zone === 'content'
    ui.grid.hidden = !(view.level === 0 && inContent && !confirmOpen && !calcOpen)
    ui.cells.forEach((cell, index) => {
      const isActive = index === view.selectedIndex
      cell.classList.toggle('cell--active', isActive)
      if (isActive && view.progress > 0) {
        cell.innerHTML = `<div class="cell__progress"><div style="width:${Math.round(view.progress * 100)}%"></div></div>`
      } else if (cell.firstChild) {
        cell.innerHTML = ''
      }
    })

    ui.quadrant.hidden = !(view.level === 1 && view.zoomRect) || keyboardZoomed
    if (!ui.quadrant.hidden) {
      const r = view.zoomRect
      place(ui.quadrant, {
        left: r.x * innerWidth,
        top: r.y * innerHeight,
        width: r.w * innerWidth,
        height: r.h * innerHeight,
      })
    }

    const targets = confirmOpen
      ? targetsFromElements(confirmButtons())
      : calcOpen
        ? targetsFromElements(calcButtons())
        : view.level === 1
        ? zoomTargets
        : []
    const selected = inContent ? pickTarget(targets, view.pointer, selectedEl) : null
    selectedEl = selected?.el ?? null
    ui.target.hidden = !selected
    ui.targetProgress.hidden = !(selected && view.progress > 0)
    if (selected) {
      place(ui.target, {
        left: selected.box.left - 4,
        top: selected.box.top - 4,
        width: selected.box.width + 8,
        height: selected.box.height + 8,
      })
      if (view.progress > 0) {
        place(ui.targetProgress, {
          left: selected.box.left,
          top: selected.box.top + selected.box.height + 8,
          width: selected.box.width,
          height: 6,
        })
        ui.targetProgress.firstElementChild.style.width = `${Math.round(view.progress * 100)}%`
      }
    }

    // Prévia do texto no teclado (só o final, que é onde a tecla entra).
    if (keyboardOpen) {
      if (keyboardField && !keyboardField.isConnected) keyboardField = findReplacement(keyboardField)
      const field = keyboardField
      const text = field ? getText(field) : ''
      const tail = text.length > 120 ? `…${text.slice(-120)}` : text
      if (ui.keyboardText.textContent !== tail) ui.keyboardText.textContent = tail
      ui.dictateButton.textContent = micOn ? '⏹ Parar ditado' : '🎤 Ditar'
      ui.dictateButton.classList.toggle('on', micOn)
    }

    let badge = ''
    if (!view.hasFace) badge = 'Rosto não detectado — olhe para a câmera'
    else if (view.zone === 'topbar') badge = '↑ Rolando para cima — volte a cabeça ao centro'
    else if (view.zone === 'bottombar') badge = '↓ Rolando para baixo — volte a cabeça ao centro'
    else if (confirmOpen) badge = 'Aponte para Sim ou Não e pisque'
    else if (calcOpen) badge = 'Aponte para a tecla e pisque · ou fale a conta · “fechar calculadora”'
    else if (keyboardOpen && view.level === 1) badge = 'Aponte para a tecla e pisque · “não” com a cabeça = voltar aos grupos'
    else if (keyboardOpen) badge = 'Aponte para um grupo de letras e pisque · ou fale o texto'
    else if (view.level === 1) badge = 'Aponte para o item e pisque para clicar · “não” com a cabeça = voltar'
    else badge = 'Aponte para uma área e pisque para ampliar · incline muito para rolar'
    ui.badge.textContent = badge
    ui.badge.hidden = false

    ui.micButton.textContent = micOn ? '⏹ Microfone' : '🎤 Microfone'
    ui.micButton.classList.toggle('on', micOn)
  }

  // Sem frames por um tempo (painel fechado, aba em segundo plano): esconde.
  setInterval(() => {
    if (!ui.layer.hidden && performance.now() - lastFrameAt > 1500) scheduleRender()
  }, 500)

  // ------------------------------------------------------------------ painel
  const announce = () => {
    try {
      chrome.runtime.sendMessage({ type: 'pageReady' }).catch(() => {})
    } catch {
      // extensão recarregada: este script antigo já não fala com ela
    }
  }
  announce()
  addEventListener('pageshow', (event) => {
    if (event.persisted) announce()
  })

  chrome.runtime.onConnect.addListener((newPort) => {
    if (newPort.name !== 'handsfree') return
    port = newPort
    port.postMessage({ type: 'hello', url: location.href })
    port.onMessage.addListener((message) => {
      switch (message.type) {
        case 'frame':
          lastFrameAt = performance.now()
          engine.handleFrame(message.frame)
          break
        case 'transcript':
          handleTranscript(message.text, message.isFinal)
          break
        case 'mic':
          micOn = message.listening
          if (!micOn) caption('')
          scheduleRender()
          break
        case 'toast':
          toast(message.text)
          break
        case 'blurField':
          // Antes de um atalho de teclado do site (ex.: "f" do YouTube).
          if (isEditable(document.activeElement)) document.activeElement.blur()
          break
        case 'exitFullscreen':
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
          break
        default:
          break
      }
    })
    port.onDisconnect.addListener(() => {
      if (port === newPort) port = null
      scheduleRender()
    })
  })
}
