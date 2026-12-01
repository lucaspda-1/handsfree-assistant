import { normalizeSpeech } from '../../src/utils/speech.js'

/**
 * Comandos de voz tratados pelo PAINEL (precisam da API de abas do Chrome,
 * que a página não tem). O resto das falas vai pra página.
 * A frase inteira precisa ser o comando, igual aos comandos do app.
 */

// Sites por nome ("abrir youtube"). Fora desta lista, só abre se a pessoa
// falar um endereço com ponto ("abrir g1.com.br"); senão segue como fala
// normal — evita conflito com "abrir teclado", "abrir calculadora" etc.
const SITES = {
  google: 'https://www.google.com',
  youtube: 'https://www.youtube.com',
  gmail: 'https://mail.google.com',
  email: 'https://mail.google.com',
  wikipedia: 'https://pt.wikipedia.org',
  whatsapp: 'https://web.whatsapp.com',
  facebook: 'https://www.facebook.com',
  instagram: 'https://www.instagram.com',
  'google maps': 'https://maps.google.com',
  mapas: 'https://maps.google.com',
  noticias: 'https://news.google.com',
}

const SEARCH_VERBS = /^\s*(?:pesquisar|pesquisa|pesquise|buscar|busca|busque|procurar|procura|procure)(?:\s+(?:por|sobre|no google))?\s+/i

export function matchPanelCommand(text) {
  const normalized = normalizeSpeech(text).replace(/[.,!?]+/g, '')
  if (!normalized) return null

  if (/^(nova aba|abrir nova aba|abre nova aba|abrir uma nova aba|abrir aba|nova guia)$/.test(normalized)) {
    return { action: 'newTab' }
  }
  if (/^(fechar aba|fecha aba|fechar esta aba|fechar essa aba|fechar guia)$/.test(normalized)) {
    return { action: 'closeTab' }
  }
  if (/^(proxima aba|aba seguinte|proxima guia|trocar de aba|trocar aba|outra aba)$/.test(normalized)) {
    return { action: 'nextTab' }
  }
  // "voltar aba" = setinha "<" do Chrome (página anterior NESTA aba);
  // "aba anterior" = trocar pra aba da esquerda. São coisas diferentes.
  if (/^(voltar aba|volta aba|voltar a aba|voltar na aba|voltar uma pagina|voltar pagina|volta pagina|pagina anterior)$/.test(normalized)) {
    return { action: 'back' }
  }
  if (/^(avancar aba|avanca aba|avancar na aba|avancar pagina|avanca pagina|proxima pagina)$/.test(normalized)) {
    return { action: 'forward' }
  }
  if (/^(aba anterior|guia anterior|ir para a aba anterior|ir pra aba anterior|voltar para a aba anterior|voltar pra aba anterior|trocar para a aba anterior)$/.test(normalized)) {
    return { action: 'prevTab' }
  }
  if (/^(recarregar|recarrega|recarregar pagina|atualizar|atualizar pagina|atualiza)$/.test(normalized)) {
    return { action: 'reload' }
  }
  // "sair" antes de "tela cheia" (as duas contêm "tela cheia").
  if (/^(sair da tela cheia|sair de tela cheia|sai da tela cheia|tirar tela cheia|tirar da tela cheia|tira da tela cheia|fechar tela cheia|desativar tela cheia|sair do modo tela cheia)$/.test(normalized)) {
    return { action: 'exitFullscreen' }
  }
  if (/^(tela cheia|modo tela cheia|colocar em tela cheia|coloca em tela cheia|deixar em tela cheia|ativar tela cheia|tela inteira|video em tela cheia|ver em tela cheia)$/.test(normalized)) {
    return { action: 'fullscreen' }
  }

  // "pesquisar receita de bolo" -> busca no Google (o termo mantém acentos).
  if (SEARCH_VERBS.test(text)) {
    const query = text.replace(SEARCH_VERBS, '').replace(/[.!?]+$/, '').trim()
    if (query) return { action: 'search', query }
  }

  // Aqui os pontos importam ("g1.com.br"): só tira pontuação do fim.
  const withDots = normalizeSpeech(text).replace(/[,!?]+/g, '').replace(/\.+$/, '').trim()
  const open = withDots.match(/^(?:abrir|abre|ir para|ir pro|ir pra|vai para|entrar no|entrar na|entrar em)(?: o| a)? (.+)$/)
  if (open) {
    const name = open[1].trim()
    if (SITES[name]) return { action: 'open', url: SITES[name] }
    if (/^[a-z0-9-]+(\s?\.\s?[a-z0-9-]+)+$/.test(name)) {
      return { action: 'open', url: `https://${name.replace(/\s/g, '')}` }
    }
  }
  if (normalized === 'google') return { action: 'open', url: SITES.google }

  return null
}

export const searchUrl = (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}`
