# Tatame Timer

Timer de rounds para academia de jiu-jitsu. A **TV mostra** e o **celular controla**.

- Tela gigante com fase (Preparação / Round / Descanso), relógio e "Round X de Y"
- Cores por fase: amarelo (preparação), preto (round), verde (descanso)
- Apitos na troca de fase e nos últimos 3 segundos (Web Audio, sem arquivos)
- Presets Kids 3min×6, Adulto 5min×10, NoGi 5min×8, Drill 2min×10 + ajuste fino, salvos no aparelho
- Controle remoto / teclado, tela cheia, tela sempre acesa
- Pareamento por QR code; vários celulares podem controlar a mesma TV

## Arquitetura

```
Celular (/#/c/CODIGO) ──ws──► Relay (Cloudflare Durable Object, 1 por sala) ──ws──► TV (/#/tv)
          ◄── estado ───────                                          ◄── comandos ──
```

A **TV é a dona do relógio**. O relay só repassa mensagens, então se a internet cair
o timer continua rodando e obedecendo ao controle remoto.

| Pasta | O que é |
|---|---|
| `packages/core` | Máquina de estados pura (TS), presets e protocolo. Testada com Vitest. |
| `apps/web` | Vite + TS sem framework. Rotas: `#/` início, `#/tv` TV, `#/c/CODIGO` controle, `#/solo` sem celular. |
| `apps/relay` | Cloudflare Worker + Durable Object com WebSocket hibernável. |
| `android/` | App Android TV / Google TV / Fire TV (Capacitor) com o build web embutido. |

## Desenvolvimento

```bash
npm install
npm run dev:relay   # relay em :8787
npm run dev         # site em :5173 (exposto na rede)
npm test            # testes do core
npm run typecheck
```

Abra a TV por `http://<IP-do-computador>:5173/#/tv` (não `localhost`) para o QR code
funcionar no celular na mesma rede. Se o celular não conectar no relay, libere o processo
`workerd` no firewall do macOS (Ajustes → Rede → Firewall).

### Teclas (controle remoto / teclado)

| Ação | Teclas |
|---|---|
| Iniciar / pausar | OK (toque curto), Espaço, Play/Pause |
| Reiniciar | Segurar OK, R, Stop |
| Fase anterior / próxima | ◀ / ▶, Rewind / FastForward |
| Trocar preset (parado) | ▲ / ▼ |
| Tela cheia | F |

## Publicação

1. **Relay**: `cd apps/relay && npx wrangler deploy` gera `wss://jj-timer-relay.<conta>.workers.dev`.
2. **Site**: crie `apps/web/.env.production` com `VITE_RELAY_URL=wss://…` e publique `apps/web/dist`
   (`npm run build`) no Cloudflare Pages ou na Vercel.

## App Android TV / Google TV / Fire TV

Funciona em qualquer TV com um dongle HDMI (Fire TV Stick, Chromecast com Google TV, TV Box Android).

1. Copie `apps/web/.env.android.example` para `apps/web/.env.android` e preencha as URLs publicadas.
   O QR code precisa apontar para o site público, pois o app roda a partir de arquivos locais.
2. `npm run android:sync` (gera o build web e copia para o projeto Android)
3. `npm run android:open` para abrir no Android Studio, ou `cd android && ./gradlew assembleDebug`
   (precisa do Android SDK). O APK sai em `android/app/build/outputs/apk/debug/`.
4. Instalar na TV/Fire Stick com depuração ADB ativa: `adb connect <ip-da-tv> && adb install app-debug.apk`

No app, a TV mantém a tela acesa (`FLAG_KEEP_SCREEN_ON`), toca os apitos sem precisar de toque e
aparece na tela inicial do Android TV (launcher leanback + banner).

## Próximos passos (roadmap)

- Cast Web Receiver (TVs com Chromecast embutido, sem instalar nada)
- Pacotes Samsung Tizen (`config.xml`) e LG webOS (`appinfo.json`) do mesmo build
- Roku (tela em BrightScript + fallback HTTP no relay, pois o Roku não tem WebSocket nativo)
