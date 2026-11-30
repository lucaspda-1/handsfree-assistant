/** Conteúdo local do "navegador": evita X-Frame-Options de sites externos. */

const article = (id, title, subtitle, sections) => ({
  id,
  kind: 'article',
  title,
  subtitle,
  url: `https://pt.wikipedia.org/wiki/${id}`,
  sections,
})

export const ARTICLES = {
  'tecnologia-assistiva': article(
    'tecnologia-assistiva',
    'Tecnologia Assistiva',
    'Recursos que ampliam a funcionalidade de pessoas com deficiência.',
    [
      {
        heading: 'O que é',
        paragraphs: [
          'Tecnologia Assistiva (TA) é um conjunto de produtos, serviços e recursos que promovem a autonomia e a participação social de pessoas com deficiência.',
          'No contexto digital, inclui leitores de tela, controle por voz,eye tracking e interfaces alternativas de navegação.',
        ],
      },
      {
        heading: 'Princípios de projeto',
        paragraphs: [
          'Antecipar a diversidade de capacidades motoras, visuais e cognitivas desde o início do projeto.',
          'Oferecer múltiplas formas de interação para a mesma ação: toque, teclado, voz e movimentos da cabeça.',
        ],
      },
      {
        heading: 'Leia também',
        paragraphs: [],
        links: [
          { label: 'Acessibilidade Web', to: 'acessibilidade-web' },
          { label: 'Visão Computacional', to: 'visao-computacional' },
        ],
      },
    ],
  ),
  'visao-computacional': article(
    'visao-computacional',
    'Visão Computacional',
    'Como máquinas interpretam imagens e vídeos em tempo real.',
    [
      {
        heading: 'Visão geral',
        paragraphs: [
          'Visão computacional extrai informações de imagens por meio de processamento e aprendizado de máquina.',
          'Modelos de malhas faciais localizam pontos de referência (landmarks) em olhos, nariz e boca a cada frame.',
        ],
      },
      {
        heading: 'EAR: razão de aspecto do olho',
        paragraphs: [
          'O EAR compara distâncias verticais e horizontais entre pontos da pálpebra. Quando o valor cai, o olho está fechado.',
          'Um limiar calibrado e um tempo mínimo de fechamento evitam cliques causados por piscadas involuntárias.',
        ],
      },
      {
        heading: 'Leia também',
        paragraphs: [],
        links: [
          { label: 'Tecnologia Assistiva', to: 'tecnologia-assistiva' },
          { label: 'Comunicação Aumentativa', to: 'comunicacao-aumentativa' },
        ],
      },
    ],
  ),
  'acessibilidade-web': article(
    'acessibilidade-web',
    'Acessibilidade Web',
    'Interfaces que podem ser usadas por todas as pessoas.',
    [
      {
        heading: 'Diretrizes',
        paragraphs: [
          'As WCAG recomendam percepção, operabilidade, compreensibilidade e robustez como pilares da acessibilidade.',
          'Áreas de clique grandes, contraste elevado e feedback visual claro ajudam tanto usuários com deficiência quanto iniciantes.',
        ],
      },
      {
        heading: 'Navegação por quadrantes',
        paragraphs: [
          'Uma grade recursiva reduz o número de movimentos necessários para atingir qualquer alvo da tela.',
          'O primeiro nível escolhe uma região; o segundo escolhe o alvo dentro dela.',
        ],
      },
      {
        heading: 'Leia também',
        paragraphs: [],
        links: [{ label: 'Tecnologia Assistiva', to: 'tecnologia-assistiva' }],
      },
    ],
  ),
  'comunicacao-aumentativa': article(
    'comunicacao-aumentativa',
    'Comunicação Aumentativa e Alternativa',
    'Formas de comunicação que complementam ou substituem a fala.',
    [
      {
        heading: 'Recursos',
        paragraphs: [
          'Pictogramas, síntese de voz e pranchas de comunicação ampliam a expressão de quem não fala fluentemente.',
          'Ditação por voz e comandos reservados funcionam como via de entrada para quem tem dificuldade motora.',
        ],
      },
      {
        heading: 'Leia também',
        paragraphs: [],
        links: [{ label: 'Acessibilidade Web', to: 'acessibilidade-web' }],
      },
    ],
  ),
}

export const HOME_PAGE = {
  id: 'inicio',
  kind: 'home',
  title: 'Wikipédia, a enciclopédia livre',
  subtitle: 'Ambiente simulado — sem iframes, sem bloqueios de segurança',
  url: 'https://www.wikipedia.org',
  sections: [
    {
      heading: 'Artigos em destaque',
      paragraphs: [
        'Use a grade com a cabeça e a piscada longa para abrir um artigo. Também é possível ditar o assunto ou usar a barra de endereços.',
      ],
      links: Object.values(ARTICLES).map((page) => ({
        label: page.title,
        to: page.id,
      })),
    },
  ],
}

export function searchPages(query) {
  const terms = String(query)
    .toLocaleLowerCase('pt-BR')
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length) return Object.values(ARTICLES)
  return Object.values(ARTICLES)
    .map((page) => {
      const haystack = `${page.title} ${page.subtitle} ${page.sections
        .flatMap((section) => [
          section.heading,
          ...(section.paragraphs ?? []),
          ...(section.links ?? []).map((link) => link.label),
        ])
        .join(' ')}`.toLocaleLowerCase('pt-BR')
      const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0)
      return { page, score }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ page }) => page)
}

export function resolveAddress(input) {
  const value = String(input ?? '').trim()
  if (!value) return HOME_PAGE

  const bare = value
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '')
  const wikiPath = bare.match(/(?:wikipedia\.org\/wiki\/)([\w-]+)/i)
  if (wikiPath && ARTICLES[wikiPath[1]]) return ARTICLES[wikiPath[1]]

  const slug = bare.replace(/\.org.*$/, '').replace(/\.com.*$/, '')
  if (ARTICLES[slug]) return ARTICLES[slug]
  if (bare.includes('wikipedia')) return HOME_PAGE

  if (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(bare) && !bare.includes(' ')) {
    const hostname = bare.split('/')[0]
    return {
      id: `externo:${hostname}`,
      kind: 'external',
      title: hostname,
      subtitle: 'Pré-visualização local (o site real abre em outra aba)',
      url: `https://${bare}`,
      sections: [
        {
          heading: 'Por que não carregamos o site aqui?',
          paragraphs: [
            'Muitos sites enviam X-Frame-Options ou CSP frame-ancestors e proíbem ser exibidos dentro de um iframe.',
            'Este protótipo mostra um resumo local e oferece um botão para abrir a página real no navegador do sistema.',
          ],
        },
      ],
    }
  }

  return {
    id: `busca:${value}`,
    kind: 'search',
    title: `Resultados para “${value}”`,
    subtitle: 'Busca no acervo local do protótipo',
    url: `https://www.wikipedia.org/w/index.php?search=${encodeURIComponent(value)}`,
    results: searchPages(value),
  }
}
