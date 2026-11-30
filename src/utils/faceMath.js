/** Geometria facial: EAR (piscada) e estimativa de yaw/pitch/roll (cabeça). */

export const LEFT_EYE = [33, 160, 158, 133, 153, 144]
export const RIGHT_EYE = [362, 385, 387, 263, 373, 380]
export const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379,
  378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
  162, 21, 54, 103, 67, 109,
]

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

/** EAR clássico: (distâncias verticais) / (2 * distância horizontal). */
export function eyeAspectRatio(landmarks, ids) {
  if (!landmarks || ids.some((id) => !landmarks[id])) return 0
  const [p0, p1, p2, p3, p4, p5] = ids.map((id) => landmarks[id])
  const horizontal = distance(p0, p3)
  if (horizontal < 1e-6) return 0
  return (distance(p1, p2) + distance(p4, p5)) / (2 * horizontal)
}

/** Extrai rotação da matriz 4x4 da FaceLandmarker (coluna-major). */
export function poseFromMatrix(matrix) {
  if (!matrix || matrix.data?.length !== 16) return null
  const { data, columns = 4 } = matrix
  const at = (row, col) => data[col * columns + row]
  return {
    yaw: Math.atan2(at(2, 0), at(2, 2)),
    pitch: Math.asin(clamp(-at(2, 1), -1, 1)),
    roll: Math.atan2(at(1, 0), at(0, 0)),
    source: 'matrix',
  }
}

/** Fallback quando a matriz de pose não vem no resultado. */
export function poseFromLandmarks(landmarks) {
  if (!landmarks?.[33] || !landmarks[263] || !landmarks[1]) {
    return { yaw: 0, pitch: 0, roll: 0, source: 'fallback' }
  }
  const left = landmarks[33]
  const right = landmarks[263]
  const nose = landmarks[1]
  const eyeDistance = distance(left, right) || 1e-6
  return {
    yaw: clamp(((nose.x - (left.x + right.x) / 2) / eyeDistance) * 0.9, -1.2, 1.2),
    pitch: clamp(((nose.y - (left.y + right.y) / 2) / eyeDistance) * 0.7, -1.2, 1.2),
    roll: Math.atan2(right.y - left.y, right.x - left.x),
    source: 'fallback',
  }
}

/**
 * Score de piscada do classificador treinado do MediaPipe (blendshapes
 * eyeBlinkLeft/eyeBlinkRight, 0 = aberto, 1 = fechado). Ao contrário do EAR
 * geométrico, é baseado em aparência (textura ao redor do olho) e não só na
 * posição dos pontos — funciona melhor para olhos cujo contorno não muda o
 * suficiente para gerar uma queda de EAR confiável.
 */
export function blinkScoreFromBlendshapes(blendshapes) {
  const categories = blendshapes?.categories
  if (!categories?.length) return null
  const scoreOf = (name) =>
    categories.find((category) => category.categoryName === name)?.score ?? 0
  const left = scoreOf('eyeBlinkLeft')
  const right = scoreOf('eyeBlinkRight')
  return { left, right, score: Math.max(left, right) }
}

export function computeFaceMetrics(result) {
  const landmarks = result?.faceLandmarks?.[0]
  if (!landmarks?.length) return null

  const earLeft = eyeAspectRatio(landmarks, LEFT_EYE)
  const earRight = eyeAspectRatio(landmarks, RIGHT_EYE)
  const pose =
    poseFromMatrix(result.facialTransformationMatrixes?.[0]) ??
    poseFromLandmarks(landmarks)
  const blink = blinkScoreFromBlendshapes(result?.faceBlendshapes?.[0])

  return {
    landmarks,
    earLeft,
    earRight,
    ear: (earLeft + earRight) / 2,
    blinkScoreLeft: blink?.left ?? null,
    blinkScoreRight: blink?.right ?? null,
    blinkScore: blink?.score ?? null,
    yaw: pose.yaw,
    pitch: pose.pitch,
    roll: pose.roll,
    poseSource: pose.source,
    yawDeg: (pose.yaw * 180) / Math.PI,
    pitchDeg: (pose.pitch * 180) / Math.PI,
    rollDeg: (pose.roll * 180) / Math.PI,
  }
}

export const clamp01 = (value) => clamp(value, 0, 1)
