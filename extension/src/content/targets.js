/**
 * Alvos clicáveis REAIS da página (links, botões, campos...). Mesmo princípio
 * do app: nada de clicar "às cegas" numa coordenada — a piscada clica no
 * elemento de verdade mais próximo de onde a cabeça aponta.
 */

const CLICKABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'textarea',
  'select',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="checkbox"]',
  '[role="combobox"]',
  '[role="searchbox"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[onclick]',
].join(',')

const MAX_TARGETS = 80

function isVisible(el, box) {
  if (box.width < 4 || box.height < 4) return false
  if (box.bottom < 0 || box.right < 0 || box.top > innerHeight || box.left > innerWidth) {
    return false
  }
  const style = getComputedStyle(el)
  if (style.visibility === 'hidden' || style.pointerEvents === 'none' || Number(style.opacity) === 0) {
    return false
  }
  // Coberto por outra coisa (menu, modal, cabeçalho fixo)? Confere o ponto
  // central: tem que ser o próprio elemento ou algo dentro dele.
  const cx = Math.min(innerWidth - 1, Math.max(0, box.left + box.width / 2))
  const cy = Math.min(innerHeight - 1, Math.max(0, box.top + box.height / 2))
  const hit = document.elementFromPoint(cx, cy)
  return Boolean(hit && (hit === el || el.contains(hit) || hit.contains(el)))
}

/**
 * Alvos cujo centro está dentro de `area` (fração da viewport:
 * {x, y, w, h}). Elementos aninhados (ex.: <a> dentro de [role=link]) contam
 * uma vez só — fica o mais externo.
 */
export function scanTargets(area, extra = []) {
  const left = area.x * innerWidth
  const top = area.y * innerHeight
  const right = left + area.w * innerWidth
  const bottom = top + area.h * innerHeight
  const found = []
  for (const el of document.querySelectorAll(CLICKABLE_SELECTOR)) {
    if (el.disabled) continue
    const box = el.getBoundingClientRect()
    const cx = box.left + box.width / 2
    const cy = box.top + box.height / 2
    if (cx < left || cx > right || cy < top || cy > bottom) continue
    if (!isVisible(el, box)) continue
    if (found.some((other) => other.el.contains(el))) continue
    for (let i = found.length - 1; i >= 0; i -= 1) {
      if (el.contains(found[i].el)) found.splice(i, 1)
    }
    found.push(toTarget(el, box))
    if (found.length >= MAX_TARGETS) break
  }
  // Botões da própria camada da extensão (microfone, nova aba...).
  for (const el of extra) {
    const box = el.getBoundingClientRect()
    const cx = box.left + box.width / 2
    const cy = box.top + box.height / 2
    if (box.width > 0 && cx >= left && cx <= right && cy >= top && cy <= bottom) {
      found.push(toTarget(el, box))
    }
  }
  return found
}

/** Alvos a partir de uma lista fixa de elementos (ex.: botões Sim/Não). */
export function targetsFromElements(elements) {
  return elements
    .map((el) => toTarget(el, el.getBoundingClientRect()))
    .filter((target) => target.box.width > 0)
}

function toTarget(el, box) {
  return {
    el,
    fracX: (box.left + box.width / 2) / innerWidth,
    fracY: (box.top + box.height / 2) / innerHeight,
    box: { left: box.left, top: box.top, width: box.width, height: box.height },
  }
}

/** Atualiza as caixas (a página pode ter rolado/mudado de layout). */
export function refreshTargets(targets) {
  return targets
    .filter((target) => target.el.isConnected)
    .map((target) => toTarget(target.el, target.el.getBoundingClientRect()))
}

// Aderência: o destaque só troca quando outro alvo estiver claramente mais
// perto (mesma regra do app, que resolveu o "pula pra cima e pros lados").
const STICKINESS = 0.035

export function pickTarget(targets, pointer, previousEl) {
  if (!targets.length) return null
  const distanceTo = (target) => Math.hypot(target.fracX - pointer.x, target.fracY - pointer.y)
  let best = targets[0]
  let bestDist = Infinity
  for (const target of targets) {
    const dist = distanceTo(target)
    if (dist < bestDist) {
      bestDist = dist
      best = target
    }
  }
  const previous = targets.find((target) => target.el === previousEl)
  if (previous && distanceTo(previous) - bestDist < STICKINESS) return previous
  return best
}
