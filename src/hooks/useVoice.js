import { useCallback, useEffect, useRef, useState } from 'react'
import config, { parseHotkey } from '../config/env'

/**
 * Entrada de voz. WEB_SPEECH usa a SpeechRecognition nativa (transcrição em
 * tempo real). HANDY_SHORTCUT dispara o atalho do Handy e, opcionalmente,
 * avisa um bridge local que realmente pressiona as teclas no sistema.
 */
export function useVoice({ onTranscript, onCommand, onError } = {}) {
  const handlers = useRef({ onTranscript, onCommand, onError })
  handlers.current = { onTranscript, onCommand, onError }

  const recognitionRef = useRef(null)
  const wantListening = useRef(false)
  const restartTimer = useRef(0)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')

  const reportError = useCallback((message) => {
    setError(message)
    handlers.current.onError?.(message)
  }, [])

  const beginRecognition = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      reportError(
        'SpeechRecognition não disponível neste navegador (use Chrome/Edge).',
      )
      wantListening.current = false
      setListening(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = config.SPEECH_LANG
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onresult = (event) => {
      let finalText = ''
      let interimText = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        const transcript = result[0]?.transcript ?? ''
        if (result.isFinal) finalText += `${transcript} `
        else interimText += transcript
      }
      if (finalText.trim()) handlers.current.onTranscript?.(finalText.trim(), true)
      if (interimText.trim()) handlers.current.onTranscript?.(interimText.trim(), false)
    }

    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      const messages = {
        'not-allowed': 'Permissão de microfone negada. Libere o acesso no navegador.',
        'service-not-allowed': 'Serviço de fala bloqueado pelo navegador.',
        network: 'Sem rede para o serviço de fala; tentando reconectar.',
      }
      reportError(messages[event.error] || `Erro de fala: ${event.error}`)
      if (event.error === 'network') return
      wantListening.current = false
      recognitionRef.current = null
      setListening(false)
    }

    recognition.onend = () => {
      if (!wantListening.current) {
        setListening(false)
        return
      }
      window.clearTimeout(restartTimer.current)
      restartTimer.current = window.setTimeout(beginRecognition, 250)
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
      setError('')
    } catch (error) {
      wantListening.current = false
      recognitionRef.current = null
      setListening(false)
      const message = error instanceof Error ? error.message : String(error)
      reportError(`Não foi possível iniciar o reconhecimento: ${message}`)
    }
  }, [reportError])

  const triggerHandy = useCallback(async () => {
    const keys = parseHotkey(config.HANDY_TRIGGER_HOTKEY)
    const target = document.activeElement || document.body
    for (const key of keys) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
    for (const key of [...keys].reverse()) {
      target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
    }

    if (!config.HANDY_BRIDGE_URL) return
    try {
      const response = await fetch(config.HANDY_BRIDGE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotkey: config.HANDY_TRIGGER_HOTKEY }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setError('')
    } catch {
      reportError(
        'Bridge do Handy offline. Rode: python bridge/handy_bridge.py',
      )
    }
  }, [reportError])

  const start = useCallback(() => {
    if (config.VOICE_ENGINE === 'HANDY_SHORTCUT') {
      triggerHandy()
      setListening(true)
      window.setTimeout(() => setListening(false), 1500)
      return
    }
    wantListening.current = true
    if (!recognitionRef.current) beginRecognition()
  }, [beginRecognition, triggerHandy])

  const stop = useCallback(() => {
    wantListening.current = false
    window.clearTimeout(restartTimer.current)
    try {
      recognitionRef.current?.stop()
    } catch {
      // O reconhecedor já estava parado.
    }
    recognitionRef.current = null
    setListening(false)
  }, [])

  const toggle = useCallback(() => {
    if (listening) stop()
    else start()
  }, [listening, start, stop])

  useEffect(
    () => () => {
      wantListening.current = false
      window.clearTimeout(restartTimer.current)
      try {
        recognitionRef.current?.stop()
      } catch {
        // Nada a liberar.
      }
    },
    [],
  )

  return { listening, error, start, stop, toggle, engine: config.VOICE_ENGINE }
}
