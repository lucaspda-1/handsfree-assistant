# CLAUDE.md

Guia rápido para retomar este projeto em qualquer máquina. Leia isto antes de mexer no código.

## O que é

Protótipo de navegador/assistente controlado por **orientação da cabeça (yaw/pitch) + piscada + voz**, para acessibilidade motora. Não é eye-tracking — o cursor é guiado pela pose da cabeça, nunca pelo olhar/pupila. Três módulos simulados (navegador local, bloco de notas, calculadora) + teclado virtual, tudo numa única janela React + MediaPipe (processamento 100% client-side, sem backend próprio).

Ver `README.md` para instruções de uso e `RELATORIO-TECNICO.md` (gitignored, local) para uma análise factual completa do código, se existir na máquina.

## Setup numa máquina nova

```bash
npm install
cp .env.example .env
npm run dev
```
Abrir `http://localhost:5173` no Chrome/Edge e permitir câmera (+ microfone, se for usar voz). O `.env` **não é versionado** — sempre recriar com `cp .env.example .env` em cada clone novo.

Bridge opcional em Python (só se `VOICE_ENGINE=HANDY_SHORTCUT` no `.env`):
```bash
python3 -m venv .venv
.venv/bin/pip install -r bridge/requirements.txt
.venv/bin/python bridge/handy_bridge.py
```

## Estado das branches

- **`main`** — **use esta como ponto de partida.** Desde 2026-12-01 está igual à `feature/chrome-extension` (fast-forward, sem merge commit): app web completo + extensão do Chrome em `extension/` (painel lateral com câmera/voz, controle de páginas reais, teclado e calculadora na página, comandos de aba). O motor de cursor/piscada/"não" fica em `src/core/handsFreeEngine.js`, compartilhado entre app e extensão. Build da extensão: `npm run build:ext` → carregar `extension/dist` sem compactação.
- `feature/chrome-extension`, `feature/virtual-keyboard`, `test/head-navigation-zoom`, `fix/voice-recognition-restart` — branches de trabalho antigas, todas já contidas na `main`.

Antes de decidir por onde continuar, rodar `git log --oneline --all --graph` pra confirmar que esse resumo ainda bate (pode ter mudado desde a última sessão).

## Arquitetura em 1 minuto

- `src/hooks/useFaceTracking.js` — abre a webcam, roda o `FaceLandmarker` do MediaPipe (WASM, local), entrega métricas a cada frame via ref (fora do ciclo de render do React).
- `src/utils/faceMath.js` — calcula EAR (geométrico) e o **score de piscada treinado do MediaPipe** (blendshapes `eyeBlinkLeft`/`eyeBlinkRight`) e a pose da cabeça (yaw/pitch/roll).
- `src/hooks/useHandsFree.js` — máquina de estados central: posição do cursor, grade 3×2 (nível 0), zoom num quadrante (nível 1), zonas de rolagem (`topbar`/`bottombar`), detecção de piscada (score do MediaPipe é o sinal principal; EAR adaptativo é só fallback) e de "chacoalhão" (cancela o zoom).
- `src/App.jsx` — orquestra tudo: ao confirmar uma piscada em zoom, escaneia o DOM por elementos clicáveis reais dentro do quadrante ampliado (`querySelectorAll`) e clica no mais próximo de onde a cabeça aponta — não existe mapeamento de coordenada "às cegas".
- `src/components/VirtualKeyboard.jsx` — reaproveita esse mesmo mecanismo: nível 0 mostra só rótulos de grupo ("A–E" etc.), nível 1 (zoom) revela as teclas reais daquele grupo, que já estavam no DOM só escondidas atrás do rótulo.
- `src/config/env.js` + `vite.config.js` — toda configuração ajustável vem do `.env`, injetada em build-time (`__APP_CONFIG__`). Editar `.env` exige reiniciar `npm run dev`.

## Pontos de atenção / não testados ainda

- Testado e confirmado pelo usuário com câmera/microfone reais (2026-12-01): teclado virtual (app e extensão), comandos de voz, "apagar" repetido, calculadora (app e extensão), mira direta e o "não" com a cabeça na calibragem atual (3 viradas rápidas). Zoom do app em página longa rolada: não testado (usuário optou por não testar).
- **Comportamento da voz após queda de rede** (`src/hooks/useVoice.js`, erro `network` no `onerror`) — foi pedido pro usuário testar manualmente, resultado não documentado aqui.
- Sem calibração guiada nem botão de recentralizar a mira (o centro assume cabeça reta pra câmera), sem botão de pausar o rastreamento. O cursor já tem zona morta contínua + suavização (`useHandsFree.js`) — ver `RELATORIO-TECNICO.md` se existir (pode estar desatualizado nisso).
- Reconhecimento de voz (`VOICE_ENGINE=WEB_SPEECH`, padrão) usa a Web Speech API do navegador — em Chrome, isso envia o áudio pros servidores da Google. A imagem da webcam nunca sai do dispositivo (só processamento local), mas o áudio pode sair. O microfone **não** liga sozinho: botão "Trocar para microfone" no topo da área de trabalho ou "Ditar" no teclado.

## Convenções desta sessão

- Comentários no código em português; mensagens de commit em inglês, com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>` quando a mudança for feita por IA.
- Sempre rodar `npm run build` antes de considerar uma mudança pronta.
- `git push` direto às vezes é bloqueado pelo classificador de auto mode nesta conta — se acontecer, pedir pro usuário rodar `git push` no terminal dele (ou usar `! git push` no chat).
