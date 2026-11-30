import { useEffect, useRef, useState } from 'react'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import config from '../config/env'
import { computeFaceMetrics } from '../utils/faceMath'

/**
 * Abre a webcam, carrega o FaceLandmarker e entrega métricas faciais a cada
 * frame. O loop roda fora do React (refs), evitando re-render a 60 fps.
 */
export function useFaceTracking(onFrame) {
  const videoRef = useRef(null)
  const metricsRef = useRef({ hasFace: false, landmarks: [], timestamp: 0 })
  const onFrameRef = useRef(onFrame)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    onFrameRef.current = onFrame
  }, [onFrame])

  useEffect(() => {
    let cancelled = false
    let stream = null
    let landmarker = null
    let animationFrame = 0
    let lastVideoTime = -1
    let frames = 0
    let fpsWindowStart = performance.now()
    let fps = 0

    async function createLandmarker() {
      const fileset = await FilesetResolver.forVisionTasks(config.MEDIAPIPE_WASM_URL)
      const options = {
        baseOptions: {
          modelAssetPath: config.FACE_LANDMARKER_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      }
      try {
        return await FaceLandmarker.createFromOptions(fileset, options)
      } catch {
        options.baseOptions.delegate = 'CPU'
        return await FaceLandmarker.createFromOptions(fileset, options)
      }
    }

    async function setup() {
      setStatus('loading')
      setError('')
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('getUserMedia indisponível (_use_ http://localhost ou HTTPS)')
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        })
        if (cancelled) return
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()

        landmarker = await createLandmarker()
        if (cancelled) return
        setStatus('ready')

        const loop = () => {
          animationFrame = requestAnimationFrame(loop)
          if (!landmarker || cancelled) return
          const currentVideo = videoRef.current
          if (!currentVideo || currentVideo.readyState < 2) return
          if (currentVideo.currentTime === lastVideoTime) return
          lastVideoTime = currentVideo.currentTime

          const now = performance.now()
          frames += 1
          if (now - fpsWindowStart >= 1000) {
            fps = Math.round((frames * 1000) / (now - fpsWindowStart))
            frames = 0
            fpsWindowStart = now
          }

          let result
          try {
            result = landmarker.detectForVideo(currentVideo, now)
          } catch {
            return
          }
          const metrics = computeFaceMetrics(result)
          const frame = metrics
            ? { ...metrics, hasFace: true, fps, timestamp: now }
            : { hasFace: false, landmarks: [], fps, timestamp: now }
          metricsRef.current = frame
          onFrameRef.current?.(frame)
        }
        loop()
      } catch (cause) {
        if (cancelled) return
        setStatus('error')
        setError(cause?.message || String(cause))
      }
    }

    setup()

    return () => {
      cancelled = true
      cancelAnimationFrame(animationFrame)
      stream?.getTracks().forEach((track) => track.stop())
      landmarker?.close?.()
    }
  }, [attempt])

  return {
    videoRef,
    metricsRef,
    status,
    error,
    retry: () => setAttempt((value) => value + 1),
  }
}
