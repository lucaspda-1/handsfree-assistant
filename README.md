# Assistente Hands-Free (React + MediaPipe)

Protótipo funcional de navegador/assistente controlado por **cabeça + piscadas + voz**, feito para acessibilidade. Toda a interação acontece dentro de uma única janela: navegador simulado, bloco de notas e calculadora. Não há iframes de sites externos (evita `X-Frame-Options`).

## Rodar localmente

Requisitos: **Node 20+**, Chrome/Edge, câmera e microfone.

```bash
git clone https://github.com/lucaspda-1/handsfree-assistant.git
cd handsfree-assistant
npm install
cp .env.example .env
npm run dev
```

Abra **http://localhost:5173** no Chrome ou Edge e permita o uso da câmera e do microfone. Para usar o Handy, veja a seção abaixo antes de testar a voz.

- Build de produção: `npm run build`
- Pré-visualização: `npm run preview`

O modelo do MediaPipe e o WASM são baixados da CDN na primeira execução (é preciso internet uma vez). Para uso offline:

```bash
mkdir -p public/wasm public/models
cp -r node_modules/@mediapipe/tasks-vision/wasm/* public/wasm/
curl -L -o public/models/face_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
```

E descomente no `.env`:

```env
MEDIAPIPE_WASM_URL=/wasm
FACE_LANDMARKER_MODEL_URL=/models/face_landmarker.task
```

## Como interagir

| Ação | Efeito |
| --- | --- |
| Mover a cabeça (yaw/pitch) | Move o destaque entre os 6 quadrantes (3x2) |
| Piscar e manter fechado por `BLINK_HOLD_DURATION_MS` | Amplia o quadrante em 6 subquadrantes (nível 2) |
| Piscar novamente no subquadrante | Clica no elemento sob ele e volta à grade principal |
| Fazer "não" com a cabeça (direita-esquerda-direita-esquerda, rápido e firme; não importa a posição de partida) | Cancela o zoom (também: botão "Cancelar zoom" ou dizer "cancelar") |
| Inclinar a cabeça para cima além do limite dos quadrantes | Rola o conteúdo para cima; volte ao centro para repetir |
| Inclinar a cabeça para baixo além do limite dos quadrantes | Rola o conteúdo para baixo; volte ao centro para repetir |
| Dizer “abrir navegador”, “bloco de notas” ou “calculadora” | Abre o módulo e foca o campo principal |
| Falar (modo `WEB_SPEECH`) | Ligue o microfone pelo botão "🎤 Trocar para microfone" no topo da área de trabalho (alcançável com cabeça + piscada), pelo "🎤 Ditar" do teclado virtual ou pelo microfone da barra superior; o texto vai para o campo focado e os comandos de voz passam a valer. O microfone não liga sozinho ao abrir o app |
| Falar (modo `HANDY_SHORTCUT`) | O Handy digita no campo focado; `confirmar`/`enter` envia |

### Fluxo hands-free recomendado

1. Abra o app no Chrome ou Edge e permita o acesso ao microfone. Em `WEB_SPEECH`, o reconhecimento começa automaticamente; o botão **Ouvindo** permite pará-lo ou reiniciá-lo.
2. Diga **“abrir bloco de notas”** (ou **“abrir calculadora”** / **“abrir navegador”**) para mudar de módulo e focar o campo principal.
3. Diga o texto ou um comando, como **“para baixo”**, **“confirmar”** ou **“voltar”**. O reconhecimento de comandos continua ativo mesmo sem um campo focado.
4. As abas foram substituídas por controles de rolagem; use comandos de voz para mudar de módulo.

No modo `HANDY_SHORTCUT`, a voz é reconhecida pelo app Handy externo; o atalho é disparado ao focar um campo, e o bridge é necessário para acionar o Handy.

### Comandos de voz reservados

`para baixo`/`rolar para baixo`, `para cima`/`rolar para cima`, `voltar`, `avançar`, `apagar` (última palavra), `confirmar`/`enter`, `cancelar`, `abrir navegador`, `abrir bloco de notas`, `abrir calculadora`, `microfone`, `barra superior`.

**Edição de texto** (ditado e teclado virtual; a frase precisa ser dita sozinha):

| Comando | Efeito |
| --- | --- |
| `apagar tudo` / `limpar` / `limpar tudo` | Abre o teclado já ampliado na pergunta "Apagar todo o texto?" (igual à tecla LIMPAR) — responda `sim`/`não` ou com a piscada |
| `apagar` | Apaga a última palavra |
| `apagar letra` | Apaga o último caractere |
| `desfazer` | Volta a última edição (frase ditada, tecla, apagar, limpar) |
| `abrir teclado` / `fechar teclado` | Mostra/esconde o teclado virtual |
| `parar` / `parar ditado` | Desliga o microfone |

**Calculadora** (diga "calculadora" para abrir; fecha o teclado e o zoom se estiverem abertos):

| Fala | Resultado |
| --- | --- |
| `vinte e cinco vezes dez` / `25 x 10` | `25 × 10` = 250 |
| `mais cinco` (depois de uma conta) | continua a conta: `25 × 10 + 5` |
| `dois mil e quinhentos dividido por cinco` | `2500 ÷ 5` |
| `dois vírgula cinco`, `dez por cento`, `três ao quadrado`, `dois elevado a dez`, `abre parênteses … fecha parênteses` | decimais, %, potência, parênteses |
| `igual` / `resultado` / `quanto dá` | mostra o resultado |
| `apagar` / `apagar letra` / `limpar` | tira o último número ou operador / o último caractere / zera (sem pergunta) |

Fala que não for conta é ignorada com um aviso ("Não entendi a conta") — nunca entra texto solto na calculadora. As teclas continuam selecionáveis com a cabeça e a piscada.

**Pontuação no meio do ditado:** `vírgula`, `ponto final`, `ponto de interrogação`, `ponto de exclamação`, `ponto e vírgula`, `nova linha`/`novo parágrafo`. Ditos sozinhos também valem `ponto`, `dois pontos`, `interrogação`, `exclamação`, `abre parênteses`, `fecha parênteses`.

Na calculadora, expressões em português são entendidas: **“vinte e cinco vezes quatro”** → `25 * 4` → `100`.

## Extensão do Chrome (navegador de verdade)

A pasta `extension/` tem uma extensão (Manifest V3) que leva o mesmo controle por cabeça, piscada e voz para o **Chrome real**: Google, YouTube, abas, links e campos de qualquer site.

```bash
npm run build:ext   # gera extension/dist
```

1. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor** e clique em **Carregar sem compactação** → `extension/dist`.
2. Fixe o ícone **Hands-Free Assistente** e clique nele: abre o painel lateral (câmera, microfone, status).
3. Na primeira vez, se o painel acusar permissão, use **Abrir página de permissão** e libere câmera e microfone.
4. Depois de mudar o código: `npm run build:ext` e ↻ no cartão da extensão.

O que ela faz:

- Grade 3×2 por cima da página; piscar amplia um quadrante e destaca os links/botões reais dali; piscar de novo clica. "Não" com a cabeça (3 viradas rápidas) volta; inclinar muito rola.
- Barra no topo da página: 🎤 Microfone · ← Voltar · ＋ Nova aba · ⇥ Próxima aba · 🧮 Calculadora.
- Selecionar um campo de texto abre um teclado na página (grupo escolhido ocupa a tela, ⌫ em todos os grupos) e liga o microfone.
- Voz: "pesquisar …", "abrir youtube", "nova aba", "fechar aba", "próxima aba", "aba anterior", "voltar aba"/"voltar" (página anterior), "tela cheia" (no YouTube, o vídeo), ditado com "apagar", "apagar tudo", "desfazer", "confirmar", e "abrir calculadora".

Limitações: não funciona em páginas `chrome://` nem na Chrome Web Store; a tela cheia do YouTube usa a permissão de depuração do Chrome (aparece por um instante a faixa "começou a depurar este navegador"); o áudio do ditado vai para o serviço de fala do Chrome (Google), a imagem da câmera nunca sai do computador.

## Configuração (`.env`)

Todas as variáveis podem ser escritas com ou sem o prefixo `VITE_` (ex.: `VITE_HEAD_SENSITIVITY_X`). O `vite.config.js` lê o `.env` e injeta os valores no app; edições exigem reiniciar o servidor.

| Variável | Padrão | Função |
| --- | --- | --- |
| `HEAD_SENSITIVITY_X` / `HEAD_SENSITIVITY_Y` | `1.5` | Ganho do cursor pela cabeça (negativo inverte o eixo) |
| `HEAD_DEADZONE` | `0.08` | Zona morta em radianos no centro |
| `BLINK_SCORE_THRESHOLD` | `0.5` | Limiar (0-1) do score de piscada treinado do MediaPipe — sinal principal de detecção de piscada |
| `BLINK_EAR_THRESHOLD` | `0.22` | Piso absoluto do EAR (fallback, só usado se o score de piscada não estiver disponível) |
| `BLINK_EAR_DROP_RATIO` | `0.15` | Queda relativa do EAR (fallback) vs. média de olho aberto aprendida em tempo real |
| `BLINK_HOLD_DURATION_MS` | `500` | Tempo de fechamento para confirmar |
| `TOPBAR_HEAD_PITCH` | `0.42` | Inclinação para cima que ativa a barra superior |
| `VOICE_ENGINE` | `WEB_SPEECH` | `WEB_SPEECH` ou `HANDY_SHORTCUT` |
| `HANDY_TRIGGER_HOTKEY` | `ctrl+alt+h` | Atalho do Handy |
| `HANDY_BRIDGE_URL` | `http://127.0.0.1:8765/trigger` | Bridge local que pressiona o atalho no SO |
| `DEFAULT_HOME_URL` | `https://www.wikipedia.org` | Página inicial simulada |
| `SPEECH_LANG` | `pt-BR` | Idioma do reconhecimento |

### Usando o Handy (voz externa)

O navegador não consegue disparar atalhos globais do sistema por segurança. Por isso, no modo `HANDY_SHORTCUT`, o app envia o atalho configurado a um bridge local opcional. Em 3 passos:

1. Troque no `.env`: `VOICE_ENGINE=HANDY_SHORTCUT` (mantenha `HANDY_TRIGGER_HOTKEY=ctrl+alt+h`) e reinicie o `npm run dev`.
2. Instale e deixe o bridge rodando em outro terminal (comandos abaixo).
3. Configure o mesmo atalho `ctrl+alt+h` no app Handy.

Ao escolher um módulo pela grade da cabeça, o campo principal é focado e o atalho é disparado sem mouse. O Handy continuará digitando nesse campo até você trocar de módulo ou usar um comando reservado.

```bash
python3 -m venv .venv
.venv/bin/pip install -r bridge/requirements.txt
.venv/bin/python bridge/handy_bridge.py
```

(Use um venv porque o `pip` do sistema pode bloquear instalações com PEP 668.)

O Handy digitará no campo focado; o app intercepta comandos e expressões matemáticas digitadas. Sem o bridge, o app ainda dispara um evento de teclado sintético dentro da página, mas ele **não** alcança apps externos.

## Painel de calibração

Canto inferior direito: mini-câmera com landmarks, EAR de cada olho, yaw/pitch/roll em graus, FPS e origem da pose (matriz 4x4 do MediaPipe, com fallback geométrico). Dicas:

- A detecção de piscada usa, por padrão, o **score de piscada treinado do MediaPipe** (`blendshapes eyeBlinkLeft`/`eyeBlinkRight`, mostrado no painel) — mais confiável que o EAR geométrico para olhos cujo contorno não muda muito ao fechar. Ajuste `BLINK_SCORE_THRESHOLD` (padrão `0.5`) se a piscada não disparar (diminua) ou disparar sozinha (aumente).
- Se por algum motivo o score de piscada não estiver disponível, o app cai para o EAR: olhos abertos costumam dar entre `0.25` e `0.35`; fechados, perto de `0`. O app aprende sozinho a média de "olho aberto" (`baseline` no painel) e considera piscada quando o EAR cair `BLINK_EAR_DROP_RATIO` (padrão 15%) abaixo dela.
- Se o destaque andar ao contrário, use valores negativos em `HEAD_SENSITIVITY_X`/`HEAD_SENSITIVITY_Y`. Se a barra superior ativar ao inclinar para baixo, defina `TOPBAR_HEAD_PITCH` negativo.
- Se o destaque tremer, aumente `HEAD_DEADZONE` ou reduza a sensibilidade.

## Estrutura

```
handsfree-assistant/
├── .env.example
├── .gitignore
├── README.md
├── index.html
├── package.json
├── vite.config.js
├── bridge/
│   ├── handy_bridge.py
│   └── requirements.txt
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── styles.css
    ├── config/env.js
    ├── data/pages.js
    ├── hooks/
    │   ├── useFaceTracking.js   # webcam + FaceLandmarker
    │   ├── useHandsFree.js      # grade, piscada, zoom, chacoalhão
    │   └── useVoice.js          # Web Speech / Handy
    ├── utils/
    │   ├── faceMath.js          # EAR e pose
    │   ├── math.js              # parser de expressões (sem eval)
    │   └── speech.js            # comandos e números em português
    └── components/
        ├── GridOverlay.jsx
        ├── CalibrationPanel.jsx
        ├── TopBar.jsx
        ├── BrowserPanel.jsx
        ├── NotepadPanel.jsx
        ├── CalculatorPanel.jsx
        └── StatusBar.jsx
```

## Limitações conhecidas

- Páginas do "navegador" são locais e temáticas; sites reais abrem em nova aba.
- `SpeechRecognition` depende do serviço de fala do navegador (Chrome/Edge) e, no modo contínuo, pode pedir permissão novamente após períodos longos.
- O controle por piscada usa o EAR médio dos dois olhos; iluminação extrema pode exigir recalibração do limiar.
