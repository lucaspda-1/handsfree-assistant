// Service worker da extensão: clicar no ícone abre o painel lateral.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error('[Hands-Free] setPanelBehavior', error))
