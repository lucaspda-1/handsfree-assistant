// Página aberta numa aba normal só pra pedir câmera + microfone uma vez.
// A permissão fica valendo pra origem da extensão (chrome-extension://<id>),
// incluindo o painel lateral, que não consegue mostrar o pedido sozinho.
const button = document.getElementById('grant')
const status = document.getElementById('status')

button.addEventListener('click', async () => {
  status.textContent = 'Aguardando a resposta do Chrome…'
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    stream.getTracks().forEach((track) => track.stop())
    status.textContent = 'Pronto! Pode fechar esta aba e voltar ao painel lateral.'
    button.disabled = true
  } catch (error) {
    status.textContent = `Não foi possível: ${error?.name || error}. Libere câmera e microfone no ícone de cadeado da barra de endereço e tente de novo.`
  }
})
