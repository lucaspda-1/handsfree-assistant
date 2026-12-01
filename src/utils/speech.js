/** Normalização de fala, comandos reservados e conversão de expressões em PT-BR. */

export function normalizeSpeech(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s.,+*/()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const COMMAND_PATTERNS = [
  { type: 'SCROLL_DOWN', match: /^(rolar para baixo|role para baixo|rola para baixo|para baixo|vai para baixo|va para baixo|descer|desce|desca|ir para baixo|baixo)$/ },
  { type: 'SCROLL_UP', match: /^(rolar para cima|role para cima|rola para cima|para cima|vai para cima|va para cima|subir|sobe|suba|ir para cima|cima)$/ },
  { type: 'BACK', match: /^(voltar|volta|retornar|voltar pagina|go back)$/ },
  { type: 'FORWARD', match: /^(avancar|avanca|avancar pagina|ir para frente|proxima pagina|proximo)$/ },
  { type: 'DELETE_WORD', match: /^(apagar|apaga|deletar|backspace|apagar ultima palavra|apagar a ultima palavra)$/ },
  { type: 'CONFIRM', match: /^(confirmar|confirma|enter|enviar|pesquisar|buscar)$/ },
  { type: 'CANCEL', match: /^(cancelar|cancela|sair do zoom|fechar zoom)$/ },
  { type: 'TAB_BROWSER', match: /^(abrir )?(navegador|web|internet)$/ },
  { type: 'TAB_NOTES', match: /^(abrir )?(bloco de notas|notas|editor|escrever)$/ },
  { type: 'TAB_CALC', match: /^(abrir )?(calculadora|calcular)$/ },
  { type: 'MIC_TOGGLE', match: /^(microfone|ouvir|escutar|ativar audio|desativar audio)$/ },
  { type: 'TO_TOPBAR', match: /^(barra superior|menu|ir para o menu)$/ },
]

/** Retorna { type } para comandos isolados ou null para ditado normal. */
export function matchVoiceCommand(text, engine = 'WEB_SPEECH') {
  const normalized = normalizeSpeech(text).replace(/[.,!?]+/g, '')
  if (!normalized) return null
  const found = COMMAND_PATTERNS.find((command) => command.match.test(normalized))
  if (found) return { type: found.type }

  // No modo Handy o texto é digitado pelo app externo; ainda assim queremos
  // interceptar frases de comando antes de elas poluírem o campo focado.
  if (engine === 'HANDY_SHORTCUT' && normalized.split(' ').length <= 6) {
    const typed = foundFromMathCommand(normalized)
    if (typed) return typed
  }
  return null
}

function foundFromMathCommand(normalized) {
  if (/^(limpar|apagar tudo|zerar calculadora)$/.test(normalized)) {
    return { type: 'CALC_CLEAR' }
  }
  return null
}

const NUMBER_WORDS = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  quatrocentos: 400,
  quinhentos: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
  mil: 1000,
}

function wordsToDigits(text) {
  const tokens = text.split(' ').filter(Boolean)
  const output = []
  let index = 0

  while (index < tokens.length) {
    const token = tokens[index]
    if (NUMBER_WORDS[token] === undefined) {
      output.push(token)
      index += 1
      continue
    }
    let total = 0
    while (index < tokens.length) {
      const current = tokens[index]
      if (current === 'e') {
        index += 1
        continue
      }
      const value = NUMBER_WORDS[current]
      if (value === undefined) break
      total += value
      index += 1
    }
    output.push(String(total))
  }
  return output.join(' ')
}

/** "vinte e cinco vezes quatro" -> "25 * 4" (null se não houver conta). */
export function speechToMath(text) {
  const normalized = normalizeSpeech(text)
  const withDigits = wordsToDigits(normalized)
  const expression = withDigits
    .replace(/\bdividido por\b/g, ' / ')
    .replace(/\bmultiplicado por\b/g, ' * ')
    .replace(/\bvezes\b/g, ' * ')
    .replace(/\bpor cento\b/g, ' / 100 ')
    .replace(/\belevado (?:a|ao) quadrado\b/g, ' ^ 2 ')
    .replace(/\bmais\b|\badicionar\b|\bsomar\b|\bsoma\b/g, ' + ')
    .replace(/\bmenos\b|\bsubtrair\b|\bdiminuir\b/g, ' - ')
    .replace(/\bpor\b/g, ' * ')
    .replace(/\s+/g, ' ')
    .trim()

  const hasOperator = /[+\-*/^]/.test(expression)
  const hasNumber = /\d/.test(expression)
  return hasOperator && hasNumber ? expression : null
}

/** Apaga a última palavra de um campo de texto. */
export function removeLastWord(value) {
  const cleaned = String(value ?? '').replace(/\s+$/, '')
  return cleaned.replace(/\S+$/, '')
}
