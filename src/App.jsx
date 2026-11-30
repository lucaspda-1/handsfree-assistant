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

const TAB_IDS = ['browser', 'notes', 'calc']
const TAB_FIELDS = {
  browser: 'address-input',
  notes: 'notes-input',
  calc: 'calc-input',
}
const OPERATORS = { '×': '*', '÷': '/', '−': '-' }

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

  const topBarRef = useRef(null)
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

  historyRef.current = history

  const activateTab = useCallback((tabId) => {
    setActiveTab(tabId)
    window.setTimeout(() => {
      const field = document.getElementById(TAB_FIELDS[tabId])
      if (!field) return
      const alreadyFocused = document.activeElement === field
      field.focus()
      if (alreadyFocused && !voiceRef.current?.listening) voiceRef.current?.start()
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
          scrollRef.current?.scrollBy({
            top: type === 'SCROLL_DOWN' ? 520 : -520,
            behavior: 'smooth',
          })
          break
        case 'BACK':
          goBack()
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
          showToast('Incline a cabeça para cima para usar a barra superior.')
          break
        case 'CALC_CLEAR':
          updateExpression('')
          setResult('0')
          break
        default:
          break
      }
    },
    [activateTab, evaluate, expression, goBack, pushPage, showToast, updateExpression],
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
        showToast(`Ouvido: “${text}” — clique em um campo para ditar.`)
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

  const voice = useVoice({
    onTranscript: handleTranscript,
    onError: setVoiceError,
  })
  voiceRef.current = voice

  const hands = useHandsFree({
    onActivate: (point) => {
      const rect = contentRef.current?.getBoundingClientRect()
      if (!rect) return
      // point vem em fração da página original (0-1). Quando o quadrante
      // está ampliado visualmente (zoomStyle), o elemento já não está mais
      // nessa posição original na tela — precisa reprojetar o ponto pra
      // onde o CSS transform realmente o desenhou, senão o clique mira no
      // lugar errado.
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
      const target = element?.closest(
        'button, a, input, textarea, [contenteditable="true"], [role="button"]',
      ) ?? element
      if (!target) return
      target.focus?.()
      target.click?.()
    },
    onCancel: () => showToast('Zoom cancelado.'),
    onTopTab: (index) => activateTab(TAB_IDS[index] ?? 'browser'),
  })
  handsRef.current = hands

  useEffect(() => {
    const onFocusIn = (event) => {
      const field = event.target
      if (
        field?.matches?.('input, textarea, [contenteditable="true"]') &&
        !field.classList.contains('calc-key')
      ) {
        prepareDictation(field)
        if (!voiceRef.current.listening) voiceRef.current.start()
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
      if (hands.zone === 'topbar') {
        setGridRect(topBarRef.current?.getBoundingClientRect() ?? null)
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
        onOpenExternal={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
      />
    )
  }, [
    activeTab,
    address,
    evaluate,
    expression,
    handleCalcKey,
    handleCopy,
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
        activeTab={activeTab}
        onTab={activateTab}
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
          {currentPanel}
        </div>
      </main>

      <StatusBar
        view={hands}
        trackingStatus={hands.status}
        listening={voice.listening}
        voiceError={voiceError}
        toast={toast}
        onCancel={hands.cancelZoom}
        onTogglePanel={() => setPanelVisible((value) => !value)}
      />

      <GridOverlay
        rect={gridRect}
        zone={hands.zone}
        level={hands.level}
        selectedIndex={hands.selectedIndex}
        progress={hands.progress}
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
