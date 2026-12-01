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

// A frase INTEIRA precisa bater com um comando (^…$): palavras de comando
// no meio de uma frase ditada continuam sendo texto normal. A ordem importa:
// o primeiro padrão que bater vence ("apagar tudo" antes de "apagar").
const COMMAND_PATTERNS = [
  // --- Edição de texto (ditado / teclado virtual) ---
  { type: 'CLEAR_ALL', match: /^(apagar tudo|apaga tudo|limpar tudo|limpa tudo|limpar|limpar texto|apagar texto|apagar todo o texto|zerar|zerar calculadora)$/ },
  { type: 'DELETE_CHAR', match: /^(apagar letra|apaga letra|apagar caractere|apagar ultima letra|apagar a ultima letra)$/ },
  { type: 'UNDO', match: /^(desfazer|desfaz|desfaca|desfazer isso)$/ },
  { type: 'KEYBOARD_OPEN', match: /^(abrir teclado|abre teclado|mostrar teclado|mostra teclado|teclado)$/ },
  { type: 'KEYBOARD_CLOSE', match: /^(fechar teclado|fecha teclado|esconder teclado|esconde teclado)$/ },
  { type: 'STOP_DICTATION', match: /^(parar|para|parar ditado|parar de ouvir|para de ouvir|desligar microfone|desliga microfone)$/ },
  { type: 'SCROLL_DOWN', match: /^(rolar para baixo|role para baixo|rola para baixo|para baixo|vai para baixo|va para baixo|descer|desce|desca|ir para baixo|baixo)$/ },
  { type: 'SCROLL_UP', match: /^(rolar para cima|role para cima|rola para cima|para cima|vai para cima|va para cima|subir|sobe|suba|ir para cima|cima)$/ },
  { type: 'BACK', match: /^(voltar|volta|retornar|voltar pagina|go back)$/ },
  { type: 'FORWARD', match: /^(avancar|avanca|avancar pagina|ir para frente|proxima pagina|proximo)$/ },
  { type: 'DELETE_WORD', match: /^(apagar|apaga|deletar|backspace|apagar ultima palavra|apagar a ultima palavra)$/ },
  { type: 'CONFIRM', match: /^(confirmar|confirma|enter|enviar|pesquisar|buscar)$/ },
  { type: 'CANCEL', match: /^(cancelar|cancela|sair do zoom|fechar zoom)$/ },
  { type: 'TAB_BROWSER', match: /^((abrir|abre|ir para|vai para)( o| a)? )?(navegador|web|internet)$/ },
  { type: 'TAB_NOTES', match: /^((abrir|abre|ir para|vai para)( o| a)? )?(bloco de notas|notas|editor|escrever)$/ },
  { type: 'TAB_CALC', match: /^((abrir|abre|ir para|vai para)( o| a)? )?(calculadora)$/ },
  { type: 'MIC_TOGGLE', match: /^(microfone|ouvir|escutar|ativar audio|desativar audio)$/ },
  { type: 'TO_TOPBAR', match: /^(barra superior|menu|ir para o menu)$/ },
]

/**
 * Comandos que só fazem sentido na calculadora (consultados só quando o
 * campo dela está focado, então "igual" no bloco de notas continua texto).
 */
export function matchCalcCommand(text) {
  const normalized = normalizeSpeech(text).replace(/[.,!?]+/g, '')
  if (/^(igual|e igual|e igual a|igual a|resultado|quanto da|quanto e|da quanto|calcular|calcula)$/.test(normalized)) {
    return 'EQUALS'
  }
  return null
}

/**
 * Resposta à confirmação do "apagar tudo\" — só é consultada enquanto há uma
 * confirmação pendente, então "sim"/"não" soltos continuam sendo texto no
 * resto do tempo. Retorna 'yes', 'no' ou null.
 */
export function matchConfirmation(text) {
  const normalized = normalizeSpeech(text).replace(/[.,!?]+/g, '')
  // "apagar"/"apaga" sozinhos NÃO são "sim": são o comando de apagar a
  // última palavra, e confundir os dois apagava o texto inteiro.
  if (/^(sim|pode apagar|pode|confirmar|confirma|confirmo|isso|sim apagar|sim apaga tudo)$/.test(normalized)) {
    return 'yes'
  }
  if (/^(nao|nao apagar|manter|mantem|cancelar|cancela|deixa)$/.test(normalized)) {
    return 'no'
  }
  return null
}

// Pontuação falada no meio do ditado. Só expressões que quase nunca são
// usadas no sentido literal ("vírgula", "ponto final", "ponto de
// interrogação"...). "Ponto", "dois pontos" etc. são ambíguos no meio de uma
// frase ("ganhei dois pontos"), então só viram pontuação quando ditos
// sozinhos (SOLO_PUNCTUATION). A ordem importa: "ponto e vírgula" antes de
// "vírgula".
const INLINE_PUNCTUATION = [
  [/\s*\bponto e v[ií]rgula(?![\p{L}])/giu, ';'],
  [/\s*\bponto de interroga[çc][ãa]o(?![\p{L}])/giu, '?'],
  [/\s*\bponto de exclama[çc][ãa]o(?![\p{L}])/giu, '!'],
  [/\s*\bponto final\b/giu, '.'],
  [/\s*\bv[ií]rgula\b/giu, ','],
  [/\s*\b(?:nova linha|pular linha|pula linha|novo par[áa]grafo)\b\s*/giu, '\n'],
]
const SOLO_PUNCTUATION = {
  ponto: '.',
  'dois pontos': ':',
  interrogacao: '?',
  exclamacao: '!',
  'abre parenteses': '(',
  'fecha parenteses': ')',
}

/** "olá vírgula tudo bem ponto de interrogação" -> "olá, tudo bem?" */
export function applySpokenPunctuation(text) {
  const solo = SOLO_PUNCTUATION[normalizeSpeech(text).replace(/[.,!?]+/g, '')]
  if (solo) return solo
  return INLINE_PUNCTUATION.reduce((result, [pattern, mark]) => result.replace(pattern, mark), text)
}

/** Junta pedaços de ditado sem espaço antes de pontuação/quebra de linha. */
export function tidyDictation(text) {
  return String(text ?? '')
    .replace(/[ \t]+([,.;:!?)])/g, '$1')
    .replace(/\([ \t]+/g, '(')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
}

/** Retorna { type } para comandos isolados ou null para ditado normal. */
export function matchVoiceCommand(text) {
  const normalized = normalizeSpeech(text).replace(/[.,!?]+/g, '')
  if (!normalized) return null
  const found = COMMAND_PATTERNS.find((command) => command.match.test(normalized))
  // "limpar"/"apagar tudo"/"zerar calculadora" (antes exclusivos do modo
  // Handy, como CALC_CLEAR) agora são CLEAR_ALL em qualquer motor de voz.
  return found ? { type: found.type } : null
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

// Converte números por extenso em dígitos: "dois mil e quinhentos" -> 2500,
// "vinte e cinco" -> 25. "mil"/"milhão" multiplicam o que veio antes (antes
// eram somados: "dois mil" virava 1002).
function wordsToDigits(text) {
  const tokens = text.split(' ').filter(Boolean)
  const output = []
  let index = 0

  const isNumberWord = (token) =>
    NUMBER_WORDS[token] !== undefined || token === 'milhao' || token === 'milhoes'

  while (index < tokens.length) {
    if (!isNumberWord(tokens[index])) {
      output.push(tokens[index])
      index += 1
      continue
    }
    let total = 0
    let group = 0
    while (index < tokens.length) {
      const current = tokens[index]
      // "e" só liga números ("vinte e cinco"); "cinco e" no fim não engole nada.
      if (current === 'e' && isNumberWord(tokens[index + 1] ?? '')) {
        index += 1
        continue
      }
      if (current === 'milhao' || current === 'milhoes') {
        total = (total + (group || 1)) * 1e6
        group = 0
      } else if (current === 'mil') {
        total += (group || 1) * 1000
        group = 0
      } else if (NUMBER_WORDS[current] !== undefined) {
        group += NUMBER_WORDS[current]
      } else {
        break
      }
      index += 1
    }
    output.push(String(total + group))
  }
  return output.join(' ')
}

/**
 * Fala -> conta. "vinte e cinco vezes 10" -> "25 * 10"; "mais cinco" ->
 * "+ 5" (o App anexa à conta atual); "cinco" -> "5". Retorna null se sobrar
 * qualquer palavra que não seja número/operador (não entendeu), pra nunca
 * jogar texto solto dentro da conta.
 */
export function speechToMath(text) {
  // Símbolos que o próprio reconhecedor às vezes já escreve (e que o
  // normalizeSpeech descartaria): "25 × 10", "25 x 10", "10 ÷ 2", "2,5".
  const prepared = String(text ?? '')
    .replace(/×/g, ' vezes ')
    .replace(/÷/g, ' dividido por ')
    .replace(/(\d)\s*[xX]\s*(?=\d)/g, '$1 vezes ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[−–—]/g, '-')
  // "por cento" sai antes da conversão de números: "cento" também é número
  // (100) e "dez por cento" viraria "10 * 100".
  const normalized = normalizeSpeech(prepared).replace(/\bpor cento\b/g, ' porcentagem ')
  const withDigits = wordsToDigits(normalized)
  const expression = withDigits
    .replace(/(\d) virgula (\d)/g, '$1.$2')
    .replace(/\bdividido por\b|\bdivide por\b|\bsobre\b/g, ' / ')
    .replace(/\bmultiplicado por\b/g, ' * ')
    .replace(/\bvezes\b/g, ' * ')
    .replace(/\bporcentagem\b/g, ' % ')
    .replace(/\b(?:elevado )?ao quadrado\b/g, ' ^ 2 ')
    .replace(/\b(?:elevado )?ao cubo\b/g, ' ^ 3 ')
    .replace(/\belevado (?:a|ao|na)\b/g, ' ^ ')
    .replace(/\babre parenteses\b/g, ' ( ')
    .replace(/\bfecha parenteses\b/g, ' ) ')
    .replace(/\bmais\b|\badicionar\b|\bsomar\b|\bsoma\b/g, ' + ')
    .replace(/\bmenos\b|\bsubtrair\b|\bdiminuir\b/g, ' - ')
    .replace(/\bpor\b/g, ' * ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!/\d/.test(expression)) return null
  if (/[^\d\s.+\-*/^%()]/.test(expression)) return null
  return expression
}

/** Apaga a última palavra de um campo de texto. */
export function removeLastWord(value) {
  const cleaned = String(value ?? '').replace(/\s+$/, '')
  return cleaned.replace(/\S+$/, '')
}
