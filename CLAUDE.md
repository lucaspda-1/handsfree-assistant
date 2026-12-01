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

## Estado das branches (nenhuma mesclada em `main`)

- `main` — estado original do Lucas, bem mais limitado que as outras.
- `fix/voice-recognition-restart` — correções de piscada/voz/zoom em cima da `main`.
- `test/head-navigation-zoom` — em cima da anterior + rolagem por inclinação (do Lucas) + ajustes meus.
- **`feature/virtual-keyboard`** (branch atual, a mais completa) — tudo acima + teclado virtual em 2 níveis. **Use esta branch como ponto de partida.**

Antes de decidir por onde continuar, rodar `git log --oneline --all --graph` pra confirmar que esse resumo ainda bate (pode ter mudado desde a última sessão).

## Arquitetura em 1 minuto

- `src/hooks/useFaceTracking.js` — abre a webcam, roda o `FaceLandmarker` do MediaPipe (WASM, local), entrega métricas a cada frame via ref (fora do ciclo de render do React).
- `src/utils/faceMath.js` — calcula EAR (geométrico) e o **score de piscada treinado do MediaPipe** (blendshapes `eyeBlinkLeft`/`eyeBlinkRight`) e a pose da cabeça (yaw/pitch/roll).
- `src/hooks/useHandsFree.js` — máquina de estados central: posição do cursor, grade 3×2 (nível 0), zoom num quadrante (nível 1), zonas de rolagem (`topbar`/`bottombar`), detecção de piscada (score do MediaPipe é o sinal principal; EAR adaptativo é só fallback) e de "chacoalhão" (cancela o zoom).
- `src/App.jsx` — orquestra tudo: ao confirmar uma piscada em zoom, escaneia o DOM por elementos clicáveis reais dentro do quadrante ampliado (`querySelectorAll`) e clica no mais próximo de onde a cabeça aponta — não existe mapeamento de coordenada "às cegas".
- `src/components/VirtualKeyboard.jsx` — reaproveita esse mesmo mecanismo: nível 0 mostra só rótulos de grupo ("A–E" etc.), nível 1 (zoom) revela as teclas reais daquele grupo, que já estavam no DOM só escondidas atrás do rótulo.
- `src/config/env.js` + `vite.config.js` — toda configuração ajustável vem do `.env`, injetada em build-time (`__APP_CONFIG__`). Editar `.env` exige reiniciar `npm run dev`.

## Pontos de atenção / não testados ainda

- **Teclado virtual nunca foi testado de ponta a ponta com piscada real** — só validado visualmente (DOM, destaque, zoom) e via câmera ao vivo reagindo à cabeça, nunca um clique completo confirmado do início ao fim.
- **Comportamento da voz após queda de rede** (`src/hooks/useVoice.js`, erro `network` no `onerror`) — foi pedido pro usuário testar manualmente, resultado não documentado aqui.
- Sem calibração guiada, sem suavização de cursor (só zona morta), sem botão de pausar o rastreamento — ver `RELATORIO-TECNICO.md` se existir, ou pedir pra gerar de novo (seção 3 do relatório lista tudo isso com `[NÃO IMPLEMENTADO]`/`[PARCIAL]`).
- Reconhecimento de voz (`VOICE_ENGINE=WEB_SPEECH`, padrão) usa a Web Speech API do navegador — em Chrome, isso envia o áudio pros servidores da Google. A imagem da webcam nunca sai do dispositivo (só processamento local), mas o áudio pode sair.

## Convenções desta sessão

- Comentários no código em português; mensagens de commit em inglês, com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>` quando a mudança for feita por IA.
- Sempre rodar `npm run build` antes de considerar uma mudança pronta.
- `git push` direto às vezes é bloqueado pelo classificador de auto mode nesta conta — se acontecer, pedir pro usuário rodar `git push` no terminal dele (ou usar `! git push` no chat).
