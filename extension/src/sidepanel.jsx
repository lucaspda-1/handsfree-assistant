import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useFaceTracking } from '../../src/hooks/useFaceTracking'
import { useVoice } from '../../src/hooks/useVoice'
import { matchVoiceCommand } from '../../src/utils/speech'
import { matchPanelCommand, searchUrl } from './panelCommands'

/**
 * Painel lateral = "cérebro" da extensão: câmera + MediaPipe + voz (que só
 * funcionam numa página da extensão) e comandos de aba. Manda pra aba ativa
 * só a pose da cabeça e as falas; quem age na página é o content script.
 */

const FRAME_INTERVAL_MS = 25 // ~40 frames/s pra página é suficiente

function useActiveTabConnection({ onContentMessage }) {
  const portRef = useRef(null)
  const windowIdRef = useRef(null)
  const connectingRef = useRef(false)
  const reconnectPendingRef = useRef(false)
  const [connection, setConnection] = useState({ state: 'connecting', url: '' })
  const onMessageRef = useRef(onContentMessage)
  onMessageRef.current = onContentMessage

  const connect = useCallback(async () => {
    if (connectingRef.current) {
      // Já conectando (ex.: página voltou do cache no meio): refaz no fim,
      // em vez de perder o pedido.
      reconnectPendingRef.current = true
      return
    }
    connectingRef.current = true
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      portRef.current?.disconnect()
      portRef.current = null
      if (!tab?.id) {
        setConnection({ state: 'unavailable', url: '' })
        return
      }

      const tryConnect = () =>
        new Promise((resolve) => {
          let settled = false
          let port
          try {
            port = chrome.tabs.connect(tab.id, { name: 'handsfree' })
          } catch {
            resolve(null)
            return
          }
          port.onMessage.addListener((message) => {
            if (message.type === 'hello' && !settled) {
              settled = true
              resolve(port)
              return
            }
            onMessageRef.current?.(message)
          })
          port.onDisconnect.addListener(() => {
            void chrome.runtime.lastError
            if (!settled) {
              settled = true
              resolve(null)
            } else if (portRef.current === port) {
              // Página navegou/recarregou: reconecta quando ela carregar.
              portRef.current = null
              setConnection((current) => ({ ...current, state: 'connecting' }))
              setTimeout(() => connectRef.current(), 600)
            }
          })
          setTimeout(() => {
            if (!settled) {
              settled = true
              port.disconnect()
              resolve(null)
            }
          }, 800)
        })

      let port = await tryConnect()
      if (!port) {
        // Aba aberta antes da instalação (sem o script ainda): injeta.
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
          port = await tryConnect()
        } catch {
          port = null
        }
      }
      portRef.current = port
      setConnection({ state: port ? 'connected' : 'unavailable', url: tab.url ?? '' })
    } finally {
      connectingRef.current = false
      if (reconnectPendingRef.current) {
        reconnectPendingRef.current = false
        setTimeout(() => connectRef.current(), 0)
      }
    }
  }, [])
  const connectRef = useRef(connect)
  connectRef.current = connect

  useEffect(() => {
    chrome.windows.getCurrent().then((win) => {
      windowIdRef.current = win.id
    })
    connect()
    const onActivated = ({ windowId }) => {
      if (windowIdRef.current == null || windowId === windowIdRef.current) connect()
    }
    const onUpdated = (tabId, info, tab) => {
      if (info.status === 'complete' && tab.active && tab.windowId === windowIdRef.current) connect()
    }
    // A página avisa quando carrega OU volta do cache de navegação
    // (voltar/avançar): nesse caso o Chrome não roda o script de novo e nem
    // sempre dispara onUpdated, e a conexão antiga já caiu — sem este aviso,
    // o segundo "voltar" se perdia.
    const onRuntimeMessage = (message, sender) => {
      if (
        message?.type === 'pageReady' &&
        sender.tab?.active &&
        (windowIdRef.current == null || sender.tab.windowId === windowIdRef.current)
      ) {
        connect()
      }
    }
    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.runtime.onMessage.addListener(onRuntimeMessage)
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.runtime.onMessage.removeListener(onRuntimeMessage)
      portRef.current?.disconnect()
    }
  }, [connect])

  const send = useCallback((message) => {
    try {
      portRef.current?.postMessage(message)
    } catch {
      portRef.current = null
    }
  }, [])

  return { connection, send, reconnect: connect }
}

const isYouTubeVideo = (url) => {
  try {
    const { hostname, pathname } = new URL(url)
    return /(^|\.)youtube\.com$/.test(hostname) && /^\/(watch|shorts|live)/.test(pathname)
  } catch {
    return false
  }
}

/**
 * Aperta uma tecla "de verdade" na aba, pelo protocolo de depuração do
 * Chrome. Necessário pra tela cheia: o Chrome só deixa um site entrar em
 * tela cheia a partir de uma ação física (tecla/clique reais), e eventos
 * criados por script não contam. Enquanto conectado, o Chrome mostra a faixa
 * "começou a depurar este navegador" — por isso conecta, aperta e já solta.
 */
async function pressRealKey(tabId, key, code, keyCode) {
  const target = { tabId }
  await chrome.debugger.attach(target, '1.3')
  try {
    const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode }
    await chrome.debugger.sendCommand(target, 'Input.dispatchKeyEvent', { ...base, type: 'keyDown', text: key })
    await chrome.debugger.sendCommand(target, 'Input.dispatchKeyEvent', { ...base, type: 'keyUp' })
  } finally {
    await chrome.debugger.detach(target).catch(() => {})
  }
}

let windowStateBeforeFullscreen = 'normal'

// Voltar/avançar pelo painel: funciona mesmo enquanto a conexão com a página
// está sendo refeita depois de uma navegação.
async function goHistory(tabId, direction) {
  try {
    if (direction < 0) await chrome.tabs.goBack(tabId)
    else await chrome.tabs.goForward(tabId)
    return null
  } catch {
    return direction < 0 ? 'Não há página anterior.' : 'Não há página seguinte.'
  }
}

async function runTabAction(action, extra = {}, send = () => {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  switch (action) {
    case 'fullscreen': {
      if (!tab?.id) return null
      if (isYouTubeVideo(tab.url)) {
        // Atalho "f" do YouTube = tela cheia do vídeo. Tira o foco de
        // qualquer campo antes (com o foco na busca, o "f" seria digitado).
        send({ type: 'blurField' })
        await new Promise((resolve) => setTimeout(resolve, 60))
        try {
          await pressRealKey(tab.id, 'f', 'KeyF', 70)
          return null
        } catch (error) {
          return `Não consegui ativar a tela cheia do vídeo (${error?.message || error}).`
        }
      }
      // Fora do YouTube: a janela do Chrome inteira em tela cheia.
      const win = await chrome.windows.get(tab.windowId)
      if (win.state !== 'fullscreen') windowStateBeforeFullscreen = win.state
      await chrome.windows.update(tab.windowId, { state: 'fullscreen' })
      return 'Tela cheia. Diga “sair da tela cheia” para voltar.'
    }
    case 'exitFullscreen': {
      send({ type: 'exitFullscreen' })
      if (tab?.windowId != null) {
        const win = await chrome.windows.get(tab.windowId)
        if (win.state === 'fullscreen') {
          await chrome.windows.update(tab.windowId, {
            state: windowStateBeforeFullscreen === 'fullscreen' ? 'normal' : windowStateBeforeFullscreen,
          })
        }
      }
      return null
    }
    case 'newTab':
      // A página de nova aba do Chrome não aceita extensões: abre o Google.
      await chrome.tabs.create({ url: 'https://www.google.com' })
      return 'Nova aba aberta.'
    case 'closeTab':
      if (tab?.id) await chrome.tabs.remove(tab.id)
      return 'Aba fechada.'
    case 'nextTab':
    case 'prevTab': {
      const tabs = await chrome.tabs.query({ currentWindow: true })
      if (tabs.length < 2 || !tab) return 'Só existe uma aba.'
      const index = tabs.findIndex((t) => t.id === tab.id)
      const step = action === 'nextTab' ? 1 : -1
      const next = tabs[(index + step + tabs.length) % tabs.length]
      await chrome.tabs.update(next.id, { active: true })
      return null
    }
    case 'reload':
      if (tab?.id) await chrome.tabs.reload(tab.id)
      return null
    case 'back':
    case 'forward':
      return tab?.id ? goHistory(tab.id, action === 'back' ? -1 : 1) : null
    case 'search':
      if (tab?.id) await chrome.tabs.update(tab.id, { url: searchUrl(extra.query) })
      return `Pesquisando: ${extra.query}`
    case 'open':
      if (tab?.id) await chrome.tabs.update(tab.id, { url: extra.url })
      return null
    default:
      return null
  }
}

function SidePanel() {
  const [paused, setPaused] = useState(false)
  const [metrics, setMetrics] = useState(null)
  const [lastHeard, setLastHeard] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const lastSentAt = useRef(0)
  const lastShownAt = useRef(0)
  const voiceRef = useRef(null)

  const { connection, send, reconnect } = useActiveTabConnection({
    onContentMessage: (message) => {
      if (message.type === 'toggleMic') voiceRef.current?.toggle()
      else if (message.type === 'micOn' && !voiceRef.current?.listening) voiceRef.current?.start()
      else if (message.type === 'tab') {
        runTabAction(message.action, {}, send).then((text) => text && send({ type: 'toast', text }))
      }
    },
  })

  // Só o necessário vai pra página: pose + piscada (nunca a imagem nem os
  // 468 pontos do rosto).
  const onFrame = useCallback(
    (frame) => {
      const now = performance.now()
      if (now - lastShownAt.current > 150) {
        lastShownAt.current = now
        setMetrics(frame)
      }
      if (pausedRef.current || now - lastSentAt.current < FRAME_INTERVAL_MS) return
      lastSentAt.current = now
      send({
        type: 'frame',
        frame: frame.hasFace
          ? {
              hasFace: true,
              timestamp: frame.timestamp,
              yaw: frame.yaw,
              pitch: frame.pitch,
              ear: frame.ear,
              earLeft: frame.earLeft,
              earRight: frame.earRight,
              blinkScore: frame.blinkScore,
              blinkScoreLeft: frame.blinkScoreLeft,
              blinkScoreRight: frame.blinkScoreRight,
              yawDeg: frame.yawDeg,
              pitchDeg: frame.pitchDeg,
              rollDeg: frame.rollDeg,
              fps: frame.fps,
              poseSource: frame.poseSource,
            }
          : { hasFace: false, timestamp: frame.timestamp },
      })
    },
    [send],
  )

  const tracking = useFaceTracking(onFrame)

  const handleTranscript = useCallback(
    (text, isFinal) => {
      if (isFinal) {
        setLastHeard(text)
        // Comandos que precisam das abas/do microfone ficam aqui.
        const panelCommand = matchPanelCommand(text)
        if (panelCommand) {
          runTabAction(panelCommand.action, panelCommand, send).then(
            (message) => message && send({ type: 'toast', text: message }),
          )
          return
        }
        const command = matchVoiceCommand(text)
        if (command?.type === 'BACK' || command?.type === 'FORWARD') {
          const action = command.type === 'BACK' ? 'back' : 'forward'
          runTabAction(action, {}, send).then((message) => message && send({ type: 'toast', text: message }))
          return
        }
        if (command?.type === 'STOP_DICTATION' || command?.type === 'MIC_TOGGLE') {
          voiceRef.current?.stop()
          return
        }
      }
      send({ type: 'transcript', text, isFinal })
    },
    [send],
  )

  const voice = useVoice({ onTranscript: handleTranscript, onError: setVoiceError })
  voiceRef.current = voice

  // A página mostra o estado do microfone no botão dela.
  useEffect(() => {
    send({ type: 'mic', listening: voice.listening })
  }, [voice.listening, send, connection])

  const permissionProblem =
    /NotAllowed|Permission|permiss/i.test(tracking.error) || /Permissão/i.test(voiceError)
  const openPermissionPage = () => chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') })

  const host = (() => {
    try {
      return new URL(connection.url).hostname
    } catch {
      return ''
    }
  })()

  return (
    <main className="panel">
      <header>
        <h1>Hands-Free</h1>
        <p className="muted">Controle o Chrome com a cabeça, piscadas e voz</p>
      </header>

      {permissionProblem && (
        <section className="card card--warn">
          <p>O Chrome ainda não liberou a câmera/microfone para a extensão.</p>
          <button type="button" onClick={openPermissionPage}>
            Abrir página de permissão
          </button>
          <p className="muted">Depois de permitir, clique em “Tentar de novo”.</p>
        </section>
      )}

      <section className="card">
        <h2>Esta aba</h2>
        {connection.state === 'connected' && (
          <p>
            Controlando <strong>{host || 'a página'}</strong>
            {paused && <span className="error"> · pausado</span>}
          </p>
        )}
        {connection.state === 'connecting' && <p className="muted">Conectando à página…</p>}
        {connection.state === 'unavailable' && (
          <>
            <p className="error">
              Esta página não pode ser controlada (páginas internas do Chrome e a Chrome Web Store
              bloqueiam extensões).
            </p>
            <button type="button" onClick={() => runTabAction('open', { url: 'https://www.google.com' })}>
              Ir para o Google
            </button>
          </>
        )}
        <div className="row">
          <button type="button" className={paused ? 'on' : ''} onClick={() => setPaused((v) => !v)}>
            {paused ? '▶ Retomar controle' : '⏸ Pausar controle'}
          </button>
          <button type="button" className={voice.listening ? 'on' : ''} onClick={voice.toggle}>
            {voice.listening ? '⏹ Microfone' : '🎤 Microfone'}
          </button>
          <button type="button" onClick={reconnect}>
            ↻
          </button>
        </div>
        {voiceError && <p className="error">{voiceError}</p>}
        {lastHeard && <p className="muted">Ouvi: “{lastHeard}”</p>}
      </section>

      <section className="card">
        <h2>Câmera</h2>
        <p>
          Estado: <strong data-status={tracking.status}>{tracking.status}</strong>
          {tracking.error && <span className="error"> — {tracking.error}</span>}
        </p>
        <video ref={tracking.videoRef} className="preview" autoPlay muted playsInline />
        {tracking.status === 'error' && (
          <button type="button" onClick={tracking.retry}>
            Tentar de novo
          </button>
        )}
        <details>
          <summary>Números da câmera</summary>
          <dl className="metrics">
            <dt>Rosto</dt>
            <dd>{metrics?.hasFace ? 'detectado' : '—'}</dd>
            <dt>Yaw / Pitch</dt>
            <dd>
              {metrics?.hasFace ? `${metrics.yawDeg.toFixed(1)}° / ${metrics.pitchDeg.toFixed(1)}°` : '—'}
            </dd>
            <dt>Piscada</dt>
            <dd>{Number.isFinite(metrics?.blinkScore) ? metrics.blinkScore.toFixed(2) : '—'}</dd>
            <dt>FPS</dt>
            <dd>{metrics?.fps ?? '—'}</dd>
          </dl>
        </details>
      </section>

      <section className="card">
        <h2>Comandos de voz</h2>
        <ul className="help">
          <li>“pesquisar <em>receita de bolo</em>” · “abrir youtube”</li>
          <li>“nova aba” · “fechar aba” · “próxima aba” · “aba anterior”</li>
          <li>“voltar” · “avançar” · “rolar para baixo/cima” · “recarregar”</li>
          <li>“tela cheia” · “sair da tela cheia” (no YouTube, o vídeo)</li>
          <li>“abrir calculadora” · “vinte e cinco vezes dez” · “igual” · “fechar calculadora”</li>
          <li>Num campo: fale o texto · “apagar” · “apagar tudo” · “desfazer” · “confirmar”</li>
          <li>“cancelar” · “parar” (desliga o microfone)</li>
        </ul>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SidePanel />
  </StrictMode>,
)
