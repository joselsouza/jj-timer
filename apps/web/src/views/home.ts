import { ROOM_RE } from '@jjt/core';
import { h } from '../lib/dom';

export function mountHome(root: HTMLElement): () => void {
  const input = h('input', {
    class: 'code-input',
    inputmode: 'text',
    autocapitalize: 'characters',
    autocomplete: 'off',
    maxlength: 6,
    placeholder: 'CÓDIGO',
    'aria-label': 'Código da TV',
  }) as HTMLInputElement;
  const err = h('div', { class: 'err' });
  const go = (e: Event): void => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase().replace(/O/g, '0').replace(/I/g, '1');
    if (!ROOM_RE.test(code)) {
      err.textContent = 'Código inválido: são 6 letras/números mostrados na TV.';
      return;
    }
    location.hash = `#/c/${code}`;
  };

  root.replaceChildren(
    h(
      'main',
      { class: 'home' },
      h(
        'header',
        { class: 'home-head' },
        h('img', { class: 'home-logo', src: './logo-512.png', alt: 'AngraFight Brazilian Jiu Jitsu' }),
        h('div', {}, h('h1', {}, 'AngraFight'), h('p', { class: 'lead' }, 'Timer de rounds. A TV mostra o tempo; o celular controla.')),
      ),
      h(
        'div',
        { class: 'cards' },
        h('a', { class: 'card tv', href: '#/tv' }, h('strong', {}, '📺 Esta tela é a TV'), h('span', {}, 'Mostra o timer e o QR code para parear o celular.')),
        h(
          'form',
          { class: 'card ctl', onsubmit: go },
          h('strong', {}, '📱 Controlar pelo celular'),
          h('span', {}, 'Leia o QR code da TV ou digite o código:'),
          h('div', { class: 'code-row' }, input, h('button', { type: 'submit' }, 'Entrar')),
          err,
        ),
        h('a', { class: 'card solo', href: '#/solo' }, h('strong', {}, '⏱ Modo solo'), h('span', {}, 'Um aparelho só, sem pareamento (notebook ligado na TV).')),
      ),
    ),
  );
  return () => {};
}
