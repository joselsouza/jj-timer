import { ROOM_RE } from '@jjt/core';
import { isPhone, startsAsTv } from './lib/env';
import './main-fonts';
import './styles.css';
import { mountAppInstall } from './views/app-install';
import { mountController } from './views/controller';
import { mountHome } from './views/home';
import { mountPlayer } from './views/player';

// Roteamento por hash: funciona em hospedagem estática, no app Android
// (arquivos locais) e nos pacotes Tizen/webOS sem configurar servidor.
// O endereço principal (sem #) já abre a tela da TV com o QR code; no celular,
// abre a página inicial, que explica como ler o QR. A página inicial também
// fica em #/inicio.

const root = document.getElementById('app')!;
let cleanup: () => void = () => {};

function route(): void {
  cleanup();
  let hash = location.hash.replace(/^#/, '') || '/';
  if (hash === '/') hash = startsAsTv() || !isPhone() ? '/tv' : '/inicio';
  const ctl = hash.match(/^\/c\/([A-Za-z0-9]{6})(?:\/([a-z0-9]+))?$/);
  document.body.className = '';

  if (hash === '/tv' || hash === '/solo') {
    document.body.className = 'is-player';
    cleanup = mountPlayer(root, hash === '/tv' ? 'tv' : 'solo');
  } else if (ctl && ROOM_RE.test(ctl[1].toUpperCase())) {
    document.body.className = 'is-controller';
    cleanup = mountController(root, ctl[1].toUpperCase(), ctl[2] ?? '');
  } else if (hash === '/app') {
    cleanup = mountAppInstall(root);
  } else {
    cleanup = mountHome(root);
  }
}

window.addEventListener('hashchange', route);
route();
