import { h, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import * as sp from '../lib/spotify';

// Painel "Música" no controle do celular (EXPERIMENTAL). Para remover a
// integração: apagar este arquivo, lib/spotify.ts, o bloco .musica do CSS e as
// linhas marcadas com "Spotify" em controller.ts e main.ts.

const K_DUCK = 'jjt:spotify:duck';
const DUCK_FACTOR = 0.35; // volume na preparação/descanso = 35% do volume do round
const POLL_MS = 5000;

export interface MusicPanel {
  el: HTMLElement;
  /** Chamado pelo controle quando a fase muda (prep, round, rest, done, idle). */
  onPhase(key: string): void;
  destroy(): void;
}

export function musicPanel(): MusicPanel | null {
  if (!sp.spotifyEnabled()) return null;

  let player: sp.PlayerState | null = null;
  let devices: sp.Device[] = [];
  let playlists: sp.Playlist[] = [];
  let busy = false;
  let duck = localStorage.getItem(K_DUCK) === '1';
  let normalVol: number | null = null; // volume "de round", restaurado depois do descanso
  let ducked = false;
  let volDragging = false;
  let poll: number | undefined;

  const msg = h('p', { class: 'musica-msg' });
  const say = (text: string, erro = false): void => {
    setText(msg, text);
    msg.classList.toggle('erro', erro);
  };

  // ---------- desconectado ----------
  // iPhone: login pelo app Spotify instalado, com o navegador como alternativa.
  // Android: só o navegador (o Spotify não devolve o login do app para sites).
  const ios = sp.isIOS();
  const login = (viaApp: boolean): void => {
    sp.startLogin(viaApp).catch((e: Error) => say(e.message, true));
    if (viaApp) window.setTimeout(() => {
      if (document.visibilityState === 'visible') say('Se o app do Spotify não abriu, toque em "Entrar pelo navegador".');
    }, 2500);
  };
  const loginBtn = h('button', { class: 'btn btn-primario', type: 'button', onclick: () => login(ios) }, ios ? 'Conectar pelo app do Spotify' : 'Conectar Spotify');
  const webLoginBtn = ios ? h('button', { class: 'musica-link musica-alt', type: 'button', onclick: () => login(false) }, 'Entrar pelo navegador') : null;
  const loggedOut = h(
    'div',
    { class: 'musica-off' },
    h('p', { class: 'musica-ajuda' }, 'Controle a música do Spotify da TV (ou de uma caixa de som com Spotify) por aqui. Precisa de conta Premium.'),
    loginBtn,
    webLoginBtn,
  );

  // ---------- conectado ----------
  const cover = h('img', { class: 'musica-capa', alt: '' }) as HTMLImageElement;
  const title = h('strong', { class: 'musica-faixa' });
  const artist = h('span', { class: 'musica-artista' });
  const where = h('span', { class: 'musica-onde' });
  const now = h('div', { class: 'musica-agora' }, cover, h('div', { class: 'musica-info' }, title, artist, where));

  const playBtn = h('button', { class: 'btn btn-primario', type: 'button', 'aria-label': 'Tocar ou pausar' });
  const transport = h(
    'div',
    { class: 'row musica-botoes' },
    h('button', { class: 'btn btn-secundario', type: 'button', 'aria-label': 'Música anterior', onclick: () => act(sp.previous) }, icon('prev')),
    playBtn,
    h('button', { class: 'btn btn-secundario', type: 'button', 'aria-label': 'Próxima música', onclick: () => act(sp.next) }, icon('next')),
  );
  playBtn.addEventListener('click', () => act(() => (player?.is_playing ? sp.pause() : sp.play(player?.device.id ?? undefined))));

  const vol = h('input', { class: 'musica-volume', type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Volume' }) as HTMLInputElement;
  const volVal = h('output', { class: 'musica-volume-valor' });
  vol.addEventListener('input', () => {
    volDragging = true;
    setText(volVal, `${vol.value}%`);
  });
  vol.addEventListener('change', () => {
    volDragging = false;
    const v = Number(vol.value);
    if (!ducked) normalVol = v;
    act(() => sp.setVolume(v));
  });
  const volRow = h('label', { class: 'musica-volume-linha' }, h('span', {}, 'Volume'), vol, volVal);

  const deviceList = h('div', { class: 'musica-aparelhos' });
  const refreshBtn = h('button', { class: 'musica-link', type: 'button', onclick: () => refreshDevices(true) }, 'Atualizar lista');

  const plSelect = h('select', { class: 'musica-playlist', 'aria-label': 'Playlist' }) as HTMLSelectElement;
  const plBtn = h('button', { class: 'btn btn-secundario', type: 'button' }, 'Tocar playlist');
  plBtn.addEventListener('click', () => {
    if (!plSelect.value) return;
    const target = player?.device.id ?? devices.find((d) => d.is_active)?.id ?? undefined;
    act(() => sp.play(target, plSelect.value));
  });
  const plRow = h('div', { class: 'musica-playlist-linha' }, plSelect, plBtn);

  const duckBox = h('input', { type: 'checkbox' }) as HTMLInputElement;
  duckBox.checked = duck;
  duckBox.addEventListener('change', () => {
    duck = duckBox.checked;
    localStorage.setItem(K_DUCK, duck ? '1' : '0');
    if (!duck && ducked) restoreVolume();
  });
  const duckRow = h('label', { class: 'musica-duck' }, duckBox, h('span', {}, 'Abaixar a música na preparação e no descanso'));

  const logoutBtn = h('button', { class: 'musica-link', type: 'button' }, 'Desconectar Spotify');
  logoutBtn.addEventListener('click', () => {
    sp.logout();
    player = null;
    devices = [];
    paint();
  });

  const loggedIn = h(
    'div',
    { class: 'musica-on' },
    now,
    transport,
    volRow,
    h('div', { class: 'musica-sub' }, h('span', {}, 'Tocar em'), refreshBtn),
    deviceList,
    openAppLink(),
    plRow,
    duckRow,
    logoutBtn,
  );

  const el = h(
    'section',
    { class: 'musica' },
    h('span', { class: 'eyebrow' }, 'Música · Spotify (teste)'),
    loggedOut,
    loggedIn,
    msg,
  );

  // ---------- ações ----------
  /** `auto`: volume automático por fase, não espera nem bloqueia os botões. */
  async function act(fn: () => Promise<unknown>, auto = false): Promise<void> {
    if (auto) {
      try {
        await fn();
      } catch (e) {
        handle(e);
      }
      return;
    }
    if (busy) return;
    busy = true;
    el.classList.add('ocupado');
    try {
      await fn();
      say('');
      navigator.vibrate?.(10);
      // O Spotify leva um instante para refletir o comando.
      window.setTimeout(refresh, 600);
    } catch (e) {
      handle(e);
    } finally {
      busy = false;
      el.classList.remove('ocupado');
    }
  }

  function handle(e: unknown): void {
    const err = e instanceof sp.SpotifyError ? e : new sp.SpotifyError(0, 'Sem conexão com o Spotify.');
    say(err.message, true);
    if (err.status === 401 && !sp.isLoggedIn()) paint();
  }

  async function refresh(): Promise<void> {
    if (!sp.isLoggedIn() || document.visibilityState !== 'visible') return;
    try {
      player = await sp.getPlayer();
      if (player?.device.volume_percent != null && normalVol === null && !ducked) normalVol = player.device.volume_percent;
      paint();
    } catch (e) {
      handle(e);
    }
  }

  async function refreshDevices(manual = false): Promise<void> {
    if (!sp.isLoggedIn()) return;
    try {
      devices = await sp.getDevices();
      if (manual) say(devices.length ? '' : 'Nenhum aparelho encontrado. Abra o app Spotify na TV e atualize.');
      paintDevices();
    } catch (e) {
      handle(e);
    }
  }

  async function loadPlaylists(): Promise<void> {
    try {
      playlists = await sp.getPlaylists();
    } catch {
      playlists = []; // endpoint pode estar restrito no Development Mode: só esconde a opção
    }
    plSelect.replaceChildren(
      h('option', { value: '' }, playlists.length ? 'Escolha uma playlist' : 'Nenhuma playlist'),
      ...playlists.map((p) => h('option', { value: p.uri }, p.name)),
    );
    plRow.style.display = playlists.length ? '' : 'none';
  }

  // ---------- volume automático ----------
  function restoreVolume(): void {
    ducked = false;
    if (normalVol !== null) act(() => sp.setVolume(normalVol!), true);
  }

  function onPhase(key: string): void {
    if (!duck || !sp.isLoggedIn() || !player?.is_playing || !player.device.supports_volume) return;
    if (key === 'round') {
      if (ducked) restoreVolume();
    } else if (key === 'prep' || key === 'rest' || key === 'done') {
      if (ducked) return;
      const base = normalVol ?? player.device.volume_percent;
      if (base === null) return;
      normalVol = base;
      ducked = true;
      act(() => sp.setVolume(base * DUCK_FACTOR), true);
    }
  }

  // ---------- pintura ----------
  function paintDevices(): void {
    const activeId = player?.device.id ?? devices.find((d) => d.is_active)?.id;
    deviceList.replaceChildren(
      ...devices.map((d) =>
        h(
          'button',
          {
            class: `musica-aparelho${d.id === activeId ? ' active' : ''}`,
            type: 'button',
            disabled: !d.id,
            onclick: () => d.id && d.id !== activeId && act(() => sp.transfer(d.id!)),
          },
          h('strong', {}, d.name),
          h('small', {}, d.id === activeId ? 'tocando aqui' : tipo(d.type)),
        ),
      ),
    );
    if (!devices.length) deviceList.replaceChildren(h('p', { class: 'musica-ajuda' }, 'Abra o app Spotify na TV e toque em "Atualizar lista", ou escolha a TV pelo app do Spotify no celular.'));
  }

  function paint(): void {
    const logged = sp.isLoggedIn();
    loggedOut.style.display = logged ? 'none' : '';
    loggedIn.style.display = logged ? '' : 'none';
    if (!logged) return;

    const item = player?.item;
    setText(title, item?.name ?? 'Nada tocando');
    setText(artist, item?.artists?.map((a) => a.name).join(', ') ?? item?.show?.name ?? '');
    setText(where, player ? `${player.is_playing ? 'Tocando' : 'Pausado'} em ${player.device.name}` : 'Escolha onde tocar abaixo');
    const imgs = item?.album?.images ?? [];
    const img = imgs.length ? imgs[imgs.length - 1].url : '';
    if (cover.getAttribute('src') !== img) img ? cover.setAttribute('src', img) : cover.removeAttribute('src');

    playBtn.replaceChildren(icon(player?.is_playing ? 'pause' : 'play'), player?.is_playing ? 'Pausar' : 'Tocar');

    const v = player?.device.volume_percent;
    volRow.style.display = player?.device.supports_volume && v != null ? '' : 'none';
    if (v != null && !volDragging) {
      vol.value = String(v);
      setText(volVal, `${v}%`);
    }
    paintDevices();
  }

  // ---------- ciclo de vida ----------
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') refresh();
  };
  document.addEventListener('visibilitychange', onVisible);

  paint();
  if (sp.isLoggedIn()) {
    refresh().then(() => refreshDevices());
    loadPlaylists();
  }
  poll = window.setInterval(refresh, POLL_MS);

  return {
    el,
    onPhase,
    destroy() {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}

/**
 * Abre o app Spotify instalado no celular (lá dá para escolher a TV em "Dispositivos").
 * Android: intent com o pacote do app, e o site do Spotify se ele não estiver instalado.
 * iPhone e outros: link universal do open.spotify.com, que o iOS entrega ao app.
 * Abre em outra aba para o controle continuar aberto.
 */
function openAppLink(): HTMLElement {
  const web = 'https://open.spotify.com/';
  const href = /Android/i.test(navigator.userAgent)
    ? `intent://open.spotify.com/#Intent;scheme=https;package=com.spotify.music;S.browser_fallback_url=${encodeURIComponent(web)};end`
    : web;
  return h('a', { class: 'btn btn-secundario musica-abrir', href, target: '_blank', rel: 'noopener' }, 'Abrir app do Spotify');
}

function tipo(t: string): string {
  const map: Record<string, string> = { TV: 'TV', Smartphone: 'celular', Computer: 'computador', Speaker: 'caixa de som', CastVideo: 'Chromecast', CastAudio: 'Chromecast' };
  return map[t] ?? t.toLowerCase();
}
