/** Avaliador de expressões sem eval(): parser recursivo (+ - * / ^ % e parênteses). */

const sanitize = (input) =>
  String(input)
    .replace(/[×x]/gi, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/,/g, '.')

function tokenize(input) {
  const tokens = []
  let index = 0
  while (index < input.length) {
    const char = input[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(char)) {
      const match = input.slice(index).match(/^(?:\d+\.?\d*|\.\d+)/)
      tokens.push({ type: 'number', value: Number(match[0]) })
      index += match[0].length
      continue
    }
    if ('+-*/^%()'.includes(char)) {
      tokens.push({ type: char, value: char })
      index += 1
      continue
    }
    throw new Error(`Caractere inválido: ${char}`)
  }
  return tokens
}

export function evaluateExpression(input) {
  const tokens = tokenize(sanitize(input))
  if (!tokens.length) throw new Error('Expressão vazia')
  let position = 0

  const peek = () => tokens[position]
  const consume = (type) => {
    if (peek()?.type !== type) throw new Error('Expressão incompleta')
    position += 1
    return true
  }

  const parseFactor = () => {
    const token = peek()
    if (token?.type === '+') {
      position += 1
      return parseFactor()
    }
    if (token?.type === '-') {
      position += 1
      return -parseFactor()
    }
    if (token?.type === 'number') {
      position += 1
      let value = token.value
      if (peek()?.type === '%') {
        position += 1
        value /= 100
      }
      return value
    }
    if (token?.type === '(') {
      position += 1
      const value = parseExpression()
      consume(')')
      return value
    }
    throw new Error('Número ou parêntese esperado')
  }

  const parsePower = () => {
    const base = parseFactor()
    if (peek()?.type === '^') {
      position += 1
      return base ** parsePower()
    }
    return base
  }

  const parseTerm = () => {
    let value = parsePower()
    while (['*', '/'].includes(peek()?.type)) {
      const operator = tokens[position++].type
      const next = parsePower()
      if (operator === '/' && next === 0) throw new Error('Divisão por zero')
      value = operator === '*' ? value * next : value / next
    }
    return value
  }

  const parseExpression = () => {
    let value = parseTerm()
    while (['+', '-'].includes(peek()?.type)) {
      const operator = tokens[position++].type
      const next = parseTerm()
      value = operator === '+' ? value + next : value - next
    }
    return value
  }

  const result = parseExpression()
  if (position !== tokens.length) throw new Error('Expressão inválida')
  if (!Number.isFinite(result)) throw new Error('Resultado inválido')
  return Math.round(result * 1e10) / 1e10
}

export function formatResult(value) {
  return String(value).replace('.', ',')
}
