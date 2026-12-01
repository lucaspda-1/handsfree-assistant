import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import config from './config/env'
import { ARTICLES, HOME_PAGE, resolveAddress } from './data/pages'
import { useHandsFree } from './hooks/useHandsFree'
import { useVoice } from './hooks/useVoice'
import { evaluateExpression, formatResult } from './utils/math'
import { matchVoiceCommand, removeLastWord, speechToMath } from './utils/speech'
import BrowserPanel from './components/BrowserPanel'
import CalculatorPanel from './components/CalculatorPanel'
import CalibrationPanel from './components/CalibrationPanel'
import GridOverlay from './components/GridOverlay'
import NotepadPanel from './components/NotepadPanel'
import StatusBar from './components/StatusBar'
import TopBar from './components/TopBar'
import VirtualKeyboard from './components/VirtualKeyboard'

const TAB_FIELDS = {
  browser: 'address-input',
  notes: 'notes-input',
  calc: 'calc-input',
}
const OPERATORS = { '×': '*', '÷': '/', '−': '-' }
const CLICKABLE_SELECTOR =
  'button, a, input, textarea, [contenteditable="true"], [role="button"]'
// O maior grupo do teclado virtual (números + espaço/apagar/confirmar) tem
// 13 teclas — o limite precisa cobrir isso pra nenhuma ficar inalcançável.
const MAX_ZOOM_TARGETS = 14
const TARGET_ACTIVE_CLASS = 'hf-target-active'

function setNativeValue(field, value) {
  const prototype =
    field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (setter) setter.call(field, value)
  else field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

export default function App() {
  const [activeTab, setActiveTab] = useState('browser')
  const [address, setAddress] = useState(config.DEFAULT_HOME_URL)
  const [history, setHistory] = useState(() => [
    resolveAddress(config.DEFAULT_HOME_URL),
  ])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [notes, setNotes] = useState('')
  const [expression, setExpression] = useState('')
  const [result, setResult] = useState('0')
  const [panelVisible, setPanelVisible] = useState(true)
  const [toast, setToast] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const [zoomTargets, setZoomTargets] = useState([])
  const [keyboardVisible, setKeyboardVisible] = useState(false)

  const scrollUpRef = useRef(null)
  const scrollDownRef = useRef(null)
  const contentRef = useRef(null)
  const scrollRef = useRef(null)
  const focusedFieldRef = useRef(null)
  const baseTextRef = useRef('')
  const finalTextRef = useRef('')
  const historyRef = useRef(history)
  const historyIndexRef = useRef(0)
  const toastTimer = useRef(0)
  const executeCommandRef = useRef(() => {})
  const handsRef = useRef(null)
  const voiceRef = useRef(null)
  const zoomTargetsRef = useRef([])
  zoomTargetsRef.current = zoomTargets

  historyRef.current = history

  const activateTab = useCallback((tabId) => {
    setActiveTab(tabId)
    window.setTimeout(() => {
      const field = document.getElementById(TAB_FIELDS[tabId])
      if (!field) return
      const alreadyFocused = document.activeElement === field
      field.focus()
      if (
        alreadyFocused &&
        config.VOICE_ENGINE === 'HANDY_SHORTCUT' &&
        !voiceRef.current?.listening
      ) {
        voiceRef.current?.start()
      }
    }, 0)
  }, [])

  const page = history[historyIndex] ?? HOME_PAGE

  const showToast = useCallback((message) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3200)
  }, [])

  const pushPage = useCallback(
    (target) => {
      const next = [...historyRef.current.slice(0, historyIndexRef.current + 1), target]
      historyRef.current = next
      historyIndexRef.current = next.length - 1
      setHistory(next)
      setHistoryIndex(next.length - 1)
      setAddress(target.url)
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [],
  )

  const scrollPage = useCallback((direction) => {
    scrollRef.current?.scrollBy({
      top: direction * 520,
      behavior: 'smooth',
    })
  }, [])

  const navigate = useCallback(
    (to) => {
      const target = to === 'inicio' ? HOME_PAGE : ARTICLES[to] ?? resolveAddress(to)
      pushPage(target)
    },
    [pushPage],
  )

  const goBack = useCallback(() => {
    if (historyIndexRef.current <= 0) {
      showToast('Não há página anterior.')
      return
    }
    historyIndexRef.current -= 1
    const index = historyIndexRef.current
    setHistoryIndex(index)
    const target = historyRef.current[index]
    setAddress(target?.url ?? config.DEFAULT_HOME_URL)
  }, [showToast])

  const goForward = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) {
      showToast('Não há página seguinte.')
      return
    }
    historyIndexRef.current += 1
    const index = historyIndexRef.current
    setHistoryIndex(index)
    const target = historyRef.current[index]
    setAddress(target?.url ?? config.DEFAULT_HOME_URL)
  }, [showToast])

  const submitAddress = useCallback(
    (event) => {
      event?.preventDefault?.()
      pushPage(resolveAddress(address))
    },
    [address, pushPage],
  )

  const evaluate = useCallback((nextExpression) => {
    try {
      setResult(formatResult(evaluateExpression(nextExpression)))
    } catch {
      setResult('—')
    }
  }, [])

  const updateExpression = useCallback(
    (next) => {
      setExpression(next)
      evaluate(next)
    },
    [evaluate],
  )

  const handleCalcKey = useCallback(
    (key, replace = false) => {
      const mapped = OPERATORS[key] ?? key
      updateExpression(replace ? mapped : `${expression}${mapped}`)
    },
    [expression, updateExpression],
  )

  const executeCommand = useCallback(
    (type) => {
      const field = focusedFieldRef.current
      switch (type) {
        case 'SCROLL_DOWN':
        case 'SCROLL_UP':
          scrollPage(type === 'SCROLL_DOWN' ? 1 : -1)
          break
        case 'BACK':
          goBack()
          break
        case 'FORWARD':
          goForward()
          break
        case 'DELETE_WORD':
          if (field?.id === 'calc-input') {
            updateExpression(expression.slice(0, -1))
          } else if (field && document.contains(field)) {
            const next = removeLastWord(field.value ?? '')
            setNativeValue(field, next)
            baseTextRef.current = next
            finalTextRef.current = ''
          }
          break
        case 'CONFIRM':
          if (field?.id === 'address-input') {
            pushPage(resolveAddress(field.value))
          } else if (field?.id === 'calc-input') {
            evaluate(expression)
          } else if (field) {
            setNativeValue(field, `${field.value ?? ''}\n`)
            baseTextRef.current = `${baseTextRef.current}\n`
          }
          break
        case 'CANCEL':
          handsRef.current?.cancelZoom?.()
          showToast('Zoom cancelado.')
          break
        case 'TAB_BROWSER':
          activateTab('browser')
          break
        case 'TAB_NOTES':
          activateTab('notes')
          break
        case 'TAB_CALC':
          activateTab('calc')
          break
        case 'MIC_TOGGLE':
          voiceRef.current?.toggle?.()
          break
        case 'TO_TOPBAR':
          showToast('Incline a cabeça para cima ou para baixo para rolar a página.')
          break
        case 'CALC_CLEAR':
          updateExpression('')
          setResult('0')
          break
        default:
          break
      }
    },
    [
      activateTab,
      evaluate,
      expression,
      goBack,
      goForward,
      pushPage,
      scrollPage,
      showToast,
      updateExpression,
    ],
  )
  executeCommandRef.current = executeCommand

  const prepareDictation = useCallback((field) => {
    focusedFieldRef.current = field
    baseTextRef.current = field.value ?? field.textContent ?? ''
    finalTextRef.current = ''
  }, [])

  const handleTranscript = useCallback(
    (text, isFinal) => {
      const command = isFinal ? matchVoiceCommand(text, config.VOICE_ENGINE) : null
      if (command) {
        executeCommandRef.current(command.type)
        return
      }

      const field = focusedFieldRef.current
      if (!field || !document.contains(field)) {
        return
      }

      if (field.id === 'calc-input') {
        if (!isFinal) return
        const math = speechToMath(text)
        if (math) {
          updateExpression(math)
          showToast(`Conta entendida: ${math}`)
        } else {
          updateExpression(`${expression}${text}`)
        }
        return
      }

      if (isFinal) {
        finalTextRef.current = `${finalTextRef.current} ${text}`.trim()
      }
      const composed = [baseTextRef.current, finalTextRef.current, isFinal ? '' : text]
        .filter(Boolean)
        .join(' ')
      setNativeValue(field, composed)
    },
    [expression, showToast, updateExpression],
  )

  // Teclado virtual: cada tecla digita direto no campo que estava focado
  // antes de abrir o teclado (mesmo alvo que a ditação por voz usa).
  const handleKeyboardKey = useCallback(
    (key) => {
      const field = focusedFieldRef.current
      if (!field || !document.contains(field)) {
        showToast('Clique em um campo para digitar.')
        return
      }

      if (key === 'ENTER') {
        executeCommandRef.current('CONFIRM')
        return
      }

      if (field.id === 'calc-input') {
        if (key === 'BACKSPACE') {
          updateExpression(expression.slice(0, -1))
        } else if (key !== ' ') {
          handleCalcKey(key)
        }
        return
      }

      const char = key === 'BACKSPACE' ? '' : key
      const next =
        key === 'BACKSPACE' ? (field.value ?? '').slice(0, -1) : `${field.value ?? ''}${char}`
      setNativeValue(field, next)
      baseTextRef.current = next
      finalTextRef.current = ''
    },
    [expression, handleCalcKey, showToast, updateExpression],
  )

  const voice = useVoice({
    onTranscript: handleTranscript,
    onError: setVoiceError,
  })
  voiceRef.current = voice

  useEffect(() => {
    if (config.VOICE_ENGINE === 'WEB_SPEECH') voice.start()
  }, [voice.start])

  const hands = useHandsFree({
    onActivate: (point) => {
      // Modo de alvos reais: dentro do zoom (nível 2), se elementos
      // clicáveis foram encontrados no quadrante, a piscada clica no alvo
      // mais próximo de onde a cabeça está apontando agora — não precisa
      // de elementFromPoint nem reprojeção, já temos a referência real do
      // elemento.
      const targets = zoomTargetsRef.current
      if (targets.length) {
        let bestIndex = 0
        let bestDist = Infinity
        targets.forEach((candidate, index) => {
          const dist = Math.hypot(candidate.preFracX - point.x, candidate.preFracY - point.y)
          if (dist < bestDist) {
            bestDist = dist
            bestIndex = index
          }
        })
        const target = targets[bestIndex]?.el
        target?.focus?.()
        target?.click?.()
        return
      }

      // Sem alvos detectados (ex.: zoom visual sem o scan de elementos,
      // modo antigo): cai pro clique por coordenada, reprojetando o ponto
      // pra posição visual real quando o quadrante está ampliado.
      const rect = contentRef.current?.getBoundingClientRect()
      if (!rect) return
      let fx = point.x
      let fy = point.y
      if (hands.level === 1 && hands.zoomRect) {
        const { x: zx, y: zy, w: zw, h: zh } = hands.zoomRect
        fx = (point.x - zx) / zw
        fy = (point.y - zy) / zh
      }
      const x = rect.left + fx * rect.width
      const y = rect.top + fy * rect.height
      const element = document.elementFromPoint(x, y)
      const target = element?.closest(CLICKABLE_SELECTOR) ?? element
      if (!target) return
      target.focus?.()
      target.click?.()
    },
    onCancel: () => showToast('Zoom cancelado.'),
    onScrollControl: (direction) => scrollPage(direction === 'up' ? -1 : 1),
  })
  handsRef.current = hands

  // Nível 2: em vez de uma subgrade genérica de 6 retângulos iguais,
  // escaneia o quadrante escolhido em busca de elementos clicáveis reais e
  // deixa a pessoa selecionar olhando direto pra eles. Mostra só os 6 mais
  // próximos do centro do quadrante; se não achar nenhum, cancela o zoom.
  useLayoutEffect(() => {
    if (hands.level !== 1 || !hands.zoomRect) {
      setZoomTargets([])
      return
    }
    const content = contentRef.current
    const contentBox = content?.getBoundingClientRect()
    if (!content || !contentBox) return

    const rect = hands.zoomRect
    const qLeft = contentBox.left + rect.x * contentBox.width
    const qTop = contentBox.top + rect.y * contentBox.height
    const qRight = qLeft + rect.w * contentBox.width
    const qBottom = qTop + rect.h * contentBox.height
    const qCenterX = (qLeft + qRight) / 2
    const qCenterY = (qTop + qBottom) / 2

    const candidates = Array.from(content.querySelectorAll(CLICKABLE_SELECTOR)).filter(
      (el) => {
        if (el.disabled) return false
        const box = el.getBoundingClientRect()
        if (box.width <= 0 || box.height <= 0) return false
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        return cx >= qLeft && cx <= qRight && cy >= qTop && cy <= qBottom
      },
    )

    if (!candidates.length) {
      setZoomTargets([])
      handsRef.current?.cancelZoom?.()
      showToast('Nada clicável neste quadrante.')
      return
    }

    const ranked = candidates
      .map((el) => {
        const box = el.getBoundingClientRect()
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        return {
          el,
          preFracX: (cx - contentBox.left) / contentBox.width,
          preFracY: (cy - contentBox.top) / contentBox.height,
          preWidth: box.width,
          preHeight: box.height,
          dist: Math.hypot(cx - qCenterX, cy - qCenterY),
        }
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_ZOOM_TARGETS)

    setZoomTargets(ranked)
  }, [hands.level, hands.zoomRect, showToast])

  // Posições de exibição dos alvos: projeta cada elemento (medido antes do
  // zoom visual) pra onde ele realmente aparece na tela depois do CSS
  // transform ampliar o quadrante escolhido.
  const zoomTargetBoxes = useMemo(() => {
    if (!zoomTargets.length || hands.level !== 1 || !hands.zoomRect) return []
    const contentBox = contentRef.current?.getBoundingClientRect()
    if (!contentBox) return []
    const rect = hands.zoomRect
    const scaleX = 1 / rect.w
    const scaleY = 1 / rect.h
    return zoomTargets.map((target) => {
      const centerXRel = (target.preFracX - rect.x) * scaleX * contentBox.width
      const centerYRel = (target.preFracY - rect.y) * scaleY * contentBox.height
      const width = target.preWidth * scaleX
      const height = target.preHeight * scaleY
      return {
        el: target.el,
        preFracX: target.preFracX,
        preFracY: target.preFracY,
        box: {
          left: contentBox.left + centerXRel - width / 2,
          top: contentBox.top + centerYRel - height / 2,
          width,
          height,
        },
      }
    })
  }, [zoomTargets, hands.level, hands.zoomRect])

  // Alvo mais próximo de onde a cabeça está apontando agora, pra destacar
  // visualmente qual seria clicado se a pessoa piscar neste instante.
  const selectedTargetIndex = useMemo(() => {
    if (!zoomTargetBoxes.length) return -1
    let bestIndex = 0
    let bestDist = Infinity
    zoomTargetBoxes.forEach((target, index) => {
      const dist = Math.hypot(target.preFracX - hands.pointer.x, target.preFracY - hands.pointer.y)
      if (dist < bestDist) {
        bestDist = dist
        bestIndex = index
      }
    })
    return bestIndex
  }, [zoomTargetBoxes, hands.pointer])

  // Em vez de desenhar uma caixa por cima, destaca o elemento real aplicando
  // uma classe nele mesmo — o contorno acompanha o formato/raio de borda
  // próprio do elemento, em vez de um retângulo genérico desalinhado.
  const activeTargetElRef = useRef(null)
  useEffect(() => {
    const nextEl = zoomTargetBoxes[selectedTargetIndex]?.el ?? null
    const prevEl = activeTargetElRef.current
    if (prevEl && prevEl !== nextEl) prevEl.classList.remove(TARGET_ACTIVE_CLASS)
    nextEl?.classList.add(TARGET_ACTIVE_CLASS)
    activeTargetElRef.current = nextEl
  }, [zoomTargetBoxes, selectedTargetIndex])

  useEffect(
    () => () => activeTargetElRef.current?.classList.remove(TARGET_ACTIVE_CLASS),
    [],
  )

  useEffect(() => {
    const onFocusIn = (event) => {
      const field = event.target
      if (
        field?.matches?.('input, textarea, [contenteditable="true"]') &&
        !field.classList.contains('calc-key')
      ) {
        prepareDictation(field)
        if (
          config.VOICE_ENGINE === 'HANDY_SHORTCUT' &&
          !voiceRef.current.listening
        ) {
          voiceRef.current.start()
        }
      }
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [prepareDictation])

  // No modo Handy o texto entra pelo app externo como digitação: interceptamos
  // comandos e expressões logo no evento de input do campo focado.
  useEffect(() => {
    if (config.VOICE_ENGINE !== 'HANDY_SHORTCUT') return undefined
    const onInput = (event) => {
      const field = event.target
      if (!field?.matches?.('input, textarea')) return
      const value = field.value ?? ''
      const command = matchVoiceCommand(value, 'HANDY_SHORTCUT')
      if (command) {
        executeCommandRef.current(command.type)
        setNativeValue(field, '')
        return
      }
      if (field.id === 'calc-input') {
        const math = speechToMath(value)
        if (math) {
          updateExpression(math)
          setNativeValue(field, '')
        }
      }
    }
    document.addEventListener('input', onInput)
    return () => document.removeEventListener('input', onInput)
  }, [updateExpression])

  const [gridRect, setGridRect] = useState(null)

  useLayoutEffect(() => {
    const update = () => {
      const content = contentRef.current?.getBoundingClientRect()
      if (!content) return
      if (hands.zone === 'topbar' || hands.zone === 'bottombar') {
        const control =
          hands.zone === 'topbar' ? scrollUpRef.current : scrollDownRef.current
        setGridRect(control?.getBoundingClientRect() ?? null)
        return
      }
      // O conteúdo do quadrante escolhido é ampliado visualmente (CSS
      // transform, veja zoomStyle) até preencher toda a área de trabalho —
      // então o overlay dos 6 subquadrantes também cobre a área inteira,
      // igual ao nível 1, em vez de ficar restrito à caixa pequena original.
      setGridRect(content)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [hands.zone])

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(notes)
      showToast('Texto copiado.')
    } catch {
      const textarea = document.getElementById('notes-input')
      textarea?.select()
      document.execCommand?.('copy')
      showToast('Texto copiado.')
    }
  }, [notes, showToast])

  const currentPanel = useMemo(() => {
    if (activeTab === 'notes') {
      return (
        <NotepadPanel
          text={notes}
          onTextChange={setNotes}
          onCopy={handleCopy}
          onClear={() => {
            setNotes('')
            baseTextRef.current = ''
            finalTextRef.current = ''
          }}
          onMic={voice.toggle}
          listening={voice.listening}
          showMic={config.VOICE_ENGINE === 'WEB_SPEECH'}
        />
      )
    }
    if (activeTab === 'calc') {
      return (
        <CalculatorPanel
          expression={expression}
          result={result}
          onKey={handleCalcKey}
          onEvaluate={() => evaluate(expression)}
          onClear={() => {
            updateExpression('')
            setResult('0')
          }}
          onBackspace={() => updateExpression(expression.slice(0, -1))}
          onMic={voice.toggle}
          listening={voice.listening}
          showMic={config.VOICE_ENGINE === 'WEB_SPEECH'}
        />
      )
    }
    return (
      <BrowserPanel
        page={page}
        address={address}
        onAddressChange={setAddress}
        onSubmit={submitAddress}
        onNavigate={navigate}
        onBack={goBack}
        onForward={goForward}
        canGoBack={historyIndex > 0}
        canGoForward={historyIndex < history.length - 1}
        onOpenExternal={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
      />
    )
  }, [
    activeTab,
    address,
    evaluate,
    expression,
    goBack,
    goForward,
    handleCalcKey,
    handleCopy,
    history.length,
    historyIndex,
    navigate,
    notes,
    page,
    result,
    submitAddress,
    updateExpression,
    voice.listening,
    voice.toggle,
  ])

  // Zoom visual: amplia o conteúdo do quadrante escolhido pra preencher a
  // área de trabalho, usando a mesma proporção da grade (3 colunas x 2
  // linhas). transform-origin fica no canto 0,0 pra simplificar a conta:
  // translate(-rect.x*escalaX*100%, -rect.y*escalaY*100%) empurra o
  // quadrante escolhido pra posição 0,0 antes de ampliar, preenchendo todo
  // o espaço antes ocupado pela tela inteira.
  const zoomStyle = useMemo(() => {
    if (hands.level !== 1 || !hands.zoomRect) {
      return { transform: 'none', transformOrigin: '0 0' }
    }
    const scaleX = 1 / hands.zoomRect.w
    const scaleY = 1 / hands.zoomRect.h
    const translateX = -hands.zoomRect.x * scaleX * 100
    const translateY = -hands.zoomRect.y * scaleY * 100
    return {
      transform: `translate(${translateX}%, ${translateY}%) scale(${scaleX}, ${scaleY})`,
      transformOrigin: '0 0',
    }
  }, [hands.level, hands.zoomRect])

  return (
    <div className="app">
      <TopBar
        scrollUpRef={scrollUpRef}
        onScrollUp={() => scrollPage(-1)}
        micActive={voice.listening}
        onMic={voice.toggle}
        showMic={config.VOICE_ENGINE === 'WEB_SPEECH'}
        trackingStatus={hands.status}
        onTogglePanel={() => setPanelVisible((value) => !value)}
        panelVisible={panelVisible}
      />

      <main
        className={`workspace ${hands.level === 1 ? 'workspace--zoomed' : ''}`}
        ref={(node) => {
          contentRef.current = node
          scrollRef.current = node
        }}
      >
        <div className="workspace__zoom-wrap" style={zoomStyle}>
          {keyboardVisible ? (
            <VirtualKeyboard
              onKey={handleKeyboardKey}
              onClose={() => setKeyboardVisible(false)}
              showPreview={hands.level === 0}
              activeGroup={hands.level === 0 ? hands.selectedIndex : -1}
            />
          ) : (
            currentPanel
          )}
        </div>
      </main>

      {hands.level === 0 && hands.zone !== 'topbar' && (
        <div className="scroll-controls" role="group" aria-label="Controles de rolagem">
          <button
            type="button"
            ref={scrollDownRef}
            className="scroll-controls__button"
            aria-label="Rolar conteúdo para baixo"
            title="Rolar para baixo"
            onClick={() => scrollPage(1)}
          >
            ↓
          </button>
        </div>
      )}

      <StatusBar
        view={hands}
        trackingStatus={hands.status}
        listening={voice.listening}
        voiceError={voiceError}
        toast={toast}
        onCancel={hands.cancelZoom}
        onTogglePanel={() => setPanelVisible((value) => !value)}
        onToggleKeyboard={() => setKeyboardVisible((value) => !value)}
        keyboardVisible={keyboardVisible}
      />

      <GridOverlay
        rect={gridRect}
        zone={hands.zone}
        level={hands.level}
        selectedIndex={hands.selectedIndex}
        progress={hands.progress}
        targets={zoomTargetBoxes}
        selectedTargetIndex={selectedTargetIndex}
      />

      <video
        ref={hands.videoRef}
        className="camera-source"
        autoPlay
        muted
        playsInline
      />

      {panelVisible ? (
        <CalibrationPanel
          videoRef={hands.videoRef}
          metricsRef={hands.metricsRef}
          metrics={hands.displayMetrics}
          status={hands.status}
          error={hands.error}
          onRetry={hands.retry}
          onClose={() => setPanelVisible(false)}
        />
      ) : (
        <button
          className="panel-reopen"
          onClick={() => setPanelVisible(true)}
          title="Abrir calibração"
        >
          Calibração
        </button>
      )}
    </div>
  )
}
