# AngraFight

Timer de rounds para academia de jiu-jitsu. A **TV mostra** e o **celular controla**.

**No ar:**
- Site: **https://timer.angrafight.com.br** (TV: `/#/tv` · controle: `/#/c/CODIGO` · solo: `/#/solo`)
  — também em https://tatame-timer.joselsouza2.workers.dev
- Relay: `wss://jj-timer-relay.joselsouza2.workers.dev` (saúde: `/health`)

- Tela gigante com fase (Preparação / Round / Descanso), relógio e "Round X de Y"
- Cores por fase: amarelo (preparação), preto (round), verde (descanso)
- Apitos na troca de fase e nos últimos 3 segundos (Web Audio, sem arquivos)
- Presets Kids 3min×6, Adulto 5min×10, NoGi 5min×8, Drill 2min×10, todos com 10 s de preparação e
  1 min de descanso (30 s no Drill). Preparação, round, descanso e rounds são editáveis no ajuste fino
  e ficam salvos no aparelho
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

## Música pelo Spotify (experimental)

O controle do celular ganha a seção **Música · Spotify (teste)**: login no Spotify pelo celular,
tocar/pausar/pular, volume, escolher onde tocar (app Spotify da TV, caixa de som etc.), playlists e
**abaixar a música na preparação e no descanso**. O token fica só no celular; relay e TV não mudam.

Configuração (uma vez):
1. Em https://developer.spotify.com/dashboard crie um app (Web API) com **Redirect URI**
   `https://timer.angrafight.com.br/` (para dev no computador: `http://127.0.0.1:5173/`).
2. Em **User Management** do app, cadastre as contas que vão usar (máx. 5; precisam ser Premium).
3. Coloque o Client ID em `VITE_SPOTIFY_CLIENT_ID` no `apps/web/.env.production` e rode `npm run deploy:web`.

Sem Client ID a seção não aparece. Para remover: `apps/web/src/lib/spotify.ts`, `apps/web/src/views/music.ts`,
o bloco `MÚSICA` do `styles.css` e as linhas marcadas "Spotify" em `main.ts` e `controller.ts`.

## Desenvolvimento

```bash
npm install
npm run dev:relay   # relay em :8787
npm run dev         # site em :5173 (exposto na rede)
npm test            # testes do core
npm run typecheck
```

Abra a TV por `http://<IP-do-computador>:5173/#/tv` (não `localhost`) para o QR code
funcionar no celular na mesma rede.

**Teste local pelo celular e firewall do macOS.** O relay local (`wrangler dev`) roda no processo
`workerd`, que o firewall do macOS pode bloquear para conexões vindas da rede. O sintoma é que a TV
no próprio Mac conecta, mas o celular fica em "Conectando…". Para liberar só durante os testes:

1. Ajustes do Sistema → Rede → Firewall → Opções…
2. Clique em "+" e adicione o binário `workerd`, que fica em
   `node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd` (na raiz do projeto)
3. Marque "Permitir conexões de entrada"

Ou, pelo Terminal:
`sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add "$PWD/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd" && sudo /usr/libexec/ApplicationFirewall/socketfilterfw --unblockapp "$PWD/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd"`

A rota oficial é o relay publicado: sem firewall a configurar, funciona em qualquer rede.

### Teclas (controle remoto / teclado)

| Ação | Teclas |
|---|---|
| Iniciar / pausar | OK (toque curto), Espaço, Play/Pause |
| Reiniciar | Segurar OK, R, Stop |
| Fase anterior / próxima | ◀ / ▶, Rewind / FastForward |
| Trocar preset (parado) | ▲ / ▼ |
| Tela cheia | F |

## Publicação (Cloudflare, plano gratuito)

Pré-requisito: `npx wrangler login` (o wrangler já vem nas dependências) (abre o navegador uma vez; confira com `npx wrangler whoami`).

```bash
npm run deploy:relay   # Worker + Durable Object (SQLite, grátis) → wss://jj-timer-relay.<conta>.workers.dev
npm run deploy:web     # build + Workers Static Assets → https://timer.angrafight.com.br (+ *.workers.dev)
```

As URLs que o build usa ficam em `apps/web/.env.production` (site) e `apps/web/.env.android` (app);
o QR code aponta para `VITE_PUBLIC_URL` (`https://timer.angrafight.com.br`).

**Domínio próprio:** `apps/web/wrangler.toml` declara `timer.angrafight.com.br` como *custom domain*.
Como a zona `angrafight.com.br` está na mesma conta Cloudflare, o `wrangler deploy` cria sozinho o
registro DNS e o certificado HTTPS. `workers_dev = true` mantém o endereço `*.workers.dev` no ar.

## App Android TV / Google TV / Fire TV

Funciona em qualquer TV com um dongle HDMI (Fire TV Stick, Chromecast com Google TV, TV Box Android).

1. `apps/web/.env.android` já aponta para o relay e o site publicados. O QR code precisa apontar para
   o site público, porque o app roda a partir de arquivos locais.
2. Android SDK (uma vez):
   ```bash
   brew install --cask android-commandlinetools
   export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
   yes | sdkmanager --licenses
   sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;37.0.0"
   echo "sdk.dir=$ANDROID_HOME" > android/local.properties
   ```
3. `npm run android:apk` faz o build web, copia para o projeto Android e roda o Gradle.
   O APK sai em `android/app/build/outputs/apk/debug/app-debug.apk`.
4. Para instalar na TV ou no Fire Stick, ative a depuração ADB no aparelho e rode
   `adb connect <ip-da-tv> && adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.

Identificador do app: `br.com.angrafight.timer` (não mude depois de publicar em loja).

### Release assinado e distribuição pela TV

O app publicado fica em **https://timer.angrafight.com.br/app.apk**. A página
**https://timer.angrafight.com.br/#/app** traz o passo a passo com o app Downloader, para Fire TV,
Google TV e Android TV.

**Chave de assinatura.** A chave fica **fora do repositório**, em `~/.keys/angrafight/`:
`angrafight-timer.jks` (alias `angrafight-timer`, RSA 4096, válida por 10000 dias) e
`keystore.properties`, que guarda as senhas. O Gradle lê esse arquivo. Em CI ou em outra máquina, use
as variáveis `ANGRAFIGHT_KEYSTORE_PROPERTIES` (caminho do arquivo) ou `ANGRAFIGHT_KEYSTORE`,
`ANGRAFIGHT_KEYSTORE_PASSWORD`, `ANGRAFIGHT_KEY_ALIAS` e `ANGRAFIGHT_KEY_PASSWORD`. O `.gitignore` bloqueia
`*.jks`, `*.keystore` e `keystore.properties`.

> ⚠️ **Faça backup da pasta `~/.keys/angrafight/`** num lugar seguro, como um gerenciador de senhas ou
> um pendrive guardado. Sem essa chave **não é possível publicar atualizações** do app: o Android
> recusa uma nova versão assinada com outra chave, e cada TV teria que desinstalar e instalar de novo.

```bash
npm run android:release   # gera android/app/build/outputs/apk/release/app-release.apk (assinado)
$ANDROID_HOME/build-tools/37.0.0/apksigner verify --print-certs android/app/build/outputs/apk/release/app-release.apk
npm run deploy:web        # build do site + copia o APK para dist/app.apk (+ app.json) + deploy
```

Para lançar uma nova versão, aumente `versionCode` (e `versionName`) em `android/app/build.gradle`,
rode `npm run android:release` e depois `npm run deploy:web`. O `scripts/stage-apk.mjs` copia o APK
para o site só no deploy. Ele não fica em `public/` para não ser embutido no próprio app nem
versionado no git. O arquivo `apps/web/public/_headers` faz o `/app.apk` sair com
`Content-Type: application/vnd.android.package-archive`.

**Testar no emulador de Android TV** (opcional):
```bash
sdkmanager "emulator" "system-images;android-34;android-tv;arm64-v8a"
avdmanager create avd -n angrafight_tv -k "system-images;android-34;android-tv;arm64-v8a" -d tv_1080p
$ANDROID_HOME/emulator/emulator -avd angrafight_tv &
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```
O app aparece em *Apps* com o banner da AngraFight e abre direto na tela da TV.

No app, a TV mantém a tela acesa (`FLAG_KEEP_SCREEN_ON`), toca os apitos sem precisar de toque e
aparece na tela inicial do Android TV (launcher leanback + banner).

## Próximos passos (roadmap)

- Cast Web Receiver (TVs com Chromecast embutido, sem instalar nada)
- Pacotes Samsung Tizen (`config.xml`) e LG webOS (`appinfo.json`) do mesmo build
- Roku (tela em BrightScript + fallback HTTP no relay, pois o Roku não tem WebSocket nativo)
