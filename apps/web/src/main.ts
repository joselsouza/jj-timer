import { ROOM_RE } from '@jjt/core';
import { startsAsTv } from './lib/env';
import { finishLogin as finishSpotifyLogin, isCallback as isSpotifyCallback } from './lib/spotify'; // Spotify (experimental)
import './main-fonts';
import './styles.css';
import { mountAppInstall } from './views/app-install';
import { mountController } from './views/controller';
import { mountHome } from './views/home';
import { mountPlayer } from './views/player';

// Roteamento por hash: funciona em hospedagem estática, no app Android
// (arquivos locais) e nos pacotes Tizen/webOS sem configurar servidor.

const root = document.getElementById('app')!;
let cleanup: () => void = () => {};

function route(): void {
  cleanup();
  const hash = location.hash.replace(/^#/, '') || (startsAsTv() ? '/tv' : '/');
  const ctl = hash.match(/^\/c\/([A-Za-z0-9]{6})$/);
  document.body.className = '';

  if (hash === '/tv' || hash === '/solo') {
    document.body.className = 'is-player';
    cleanup = mountPlayer(root, hash === '/tv' ? 'tv' : 'solo');
  } else if (ctl && ROOM_RE.test(ctl[1].toUpperCase())) {
    document.body.className = 'is-controller';
    cleanup = mountController(root, ctl[1].toUpperCase());
  } else if (hash === '/app') {
    cleanup = mountAppInstall(root);
  } else {
    cleanup = mountHome(root);
  }
}

window.addEventListener('hashchange', route);
// Spotify (experimental): voltando do login, troca o código pelo token antes de abrir a tela.
if (isSpotifyCallback()) finishSpotifyLogin().then(route, route);
else route();
