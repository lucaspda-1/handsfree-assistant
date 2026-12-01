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
  matchConfirmation,
  matchVoiceCommand,
  removeLastWord,
} from '../../../src/utils/speech'
import styles from './overlay.css?raw'
import { pickTarget, refreshTargets, scanTargets, targetsFromElements } from './targets'
import { appendText, getText, isEditable, setText, submitField } from './text'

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
      <div class="grid">${'<div class="cell"></div>'.repeat(6)}</div>
      <div class="quadrant" hidden></div>
      <div class="target" hidden></div>
      <div class="target-progress" hidden><div></div></div>
      <div class="pointer" hidden></div>
      <div class="toolbar" role="toolbar" aria-label="Hands-Free">
        <button type="button" data-action="mic">🎤 Microfone</button>
        <button type="button" data-action="back">← Voltar</button>
        <button type="button" data-action="newTab">＋ Nova aba</button>
        <button type="button" data-action="nextTab">⇥ Próxima aba</button>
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

  const $ = (selector) => shadow.querySelector(selector)
  const ui = {
    layer: $('.layer'),
    grid: $('.grid'),
    cells: [...shadow.querySelectorAll('.cell')],
    quadrant: $('.quadrant'),
    target: $('.target'),
    targetProgress: $('.target-progress'),
    pointer: $('.pointer'),
    toolbar: $('.toolbar'),
    micButton: $('[data-action="mic"]'),
    caption: $('.caption'),
    toast: $('.toast'),
    badge: $('.badge'),
    confirm: $('.confirm'),
  }
  const toolbarButtons = () => [...ui.toolbar.querySelectorAll('button')]
  const confirmButtons = () => [...ui.confirm.querySelectorAll('button')]

  // ------------------------------------------------------------------ estado
  let port = null
  let lastFrameAt = 0
  let micOn = false
  let confirmOpen = false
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

  const currentField = () => {
    const active = document.activeElement
    if (isEditable(active)) return active
    return lastField?.isConnected ? lastField : null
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

  function runToolbarAction(action) {
    switch (action) {
      case 'mic':
        send({ type: 'toggleMic' })
        break
      case 'back':
        history.back()
        break
      case 'newTab':
      case 'nextTab':
        send({ type: 'tab', action })
        break
      case 'confirmYes':
        confirmClear()
        break
      case 'confirmNo':
        closeConfirm('Texto mantido.')
        break
      default:
        break
    }
  }
  // Mouse também funciona nos botões da barra/confirmação.
  shadow.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-action]')
    if (button) runToolbarAction(button.dataset.action)
  })

  function activate(el) {
    if (shadow.contains(el)) {
      runToolbarAction(el.dataset.action)
      return
    }
    el.focus?.({ preventScroll: true })
    if (isEditable(el)) {
      lastField = el
      // Campo de texto escolhido: liga o microfone pra já poder ditar.
      if (!micOn) send({ type: 'micOn' })
      toast('Campo selecionado. Fale o texto, ou diga “pesquisar …”.')
      return
    }
    el.click?.()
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
        setText(
          field,
          type === 'DELETE_WORD' ? removeLastWord(getText(field)) : getText(field).slice(0, -1),
        )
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
      case 'TAB_BROWSER':
      case 'TAB_NOTES':
      case 'TAB_CALC':
      case 'KEYBOARD_OPEN':
      case 'KEYBOARD_CLOSE':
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
      directMode: confirmOpen,
      onActivate: (point) => {
        const targets = confirmOpen ? targetsFromElements(confirmButtons()) : zoomTargets
        const target =
          targets.find((candidate) => candidate.el === selectedEl) ?? pickTarget(targets, point, null)
        if (target) activate(target.el)
        return false
      },
      onCancel: () => {
        if (!suppressCancelToast) toast('Zoom cancelado.')
        suppressCancelToast = false
      },
      onScrollControl: (direction) => scrollPage(direction === 'up' ? -1 : 1),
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
      zoomTargets = scanTargets(view.zoomRect, toolbarButtons())
      if (!zoomTargets.length) {
        suppressCancelToast = true
        engine.cancelZoom()
        toast('Nada clicável neste quadrante.')
      }
    } else if (view.level !== 1) {
      zoomTargets = []
    }
    previousLevel = view.level

    // A página rola/muda: atualiza as caixas dos alvos de tempos em tempos.
    const now = performance.now()
    if (zoomTargets.length && (targetsDirty || now - lastRefreshAt > 300)) {
      zoomTargets = refreshTargets(zoomTargets)
      targetsDirty = false
      lastRefreshAt = now
    }

    const inContent = view.zone === 'content'
    ui.grid.hidden = !(view.level === 0 && inContent && !confirmOpen)
    ui.cells.forEach((cell, index) => {
      const isActive = index === view.selectedIndex
      cell.classList.toggle('cell--active', isActive)
      if (isActive && view.progress > 0) {
        cell.innerHTML = `<div class="cell__progress"><div style="width:${Math.round(view.progress * 100)}%"></div></div>`
      } else if (cell.firstChild) {
        cell.innerHTML = ''
      }
    })

    ui.quadrant.hidden = !(view.level === 1 && view.zoomRect)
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

    ui.pointer.hidden = !view.hasFace || !inContent
    ui.pointer.style.left = `${view.pointer.x * innerWidth}px`
    ui.pointer.style.top = `${view.pointer.y * innerHeight}px`

    let badge = ''
    if (!view.hasFace) badge = 'Rosto não detectado — olhe para a câmera'
    else if (view.zone === 'topbar') badge = '↑ Rolando para cima — volte a cabeça ao centro'
    else if (view.zone === 'bottombar') badge = '↓ Rolando para baixo — volte a cabeça ao centro'
    else if (confirmOpen) badge = 'Aponte para Sim ou Não e pisque'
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
