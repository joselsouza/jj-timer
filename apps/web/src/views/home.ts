import { ROOM_RE } from '@jjt/core';
import { h } from '../lib/dom';

// Página inicial no padrão visual do gestao.angrafight.com.br (tela de login).

export function mountHome(root: HTMLElement): () => void {
  const input = h('input', {
    id: 'codigo',
    class: 'input code-input',
    inputmode: 'text',
    autocapitalize: 'characters',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: 6,
    placeholder: 'EX.: H8YG64',
  }) as HTMLInputElement;
  const err = h('div', { class: 'err', role: 'alert' });
  const go = (e: Event): void => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase().replace(/O/g, '0').replace(/I/g, '1');
    if (!ROOM_RE.test(code)) {
      err.textContent = 'Código inválido: são as 6 letras e números que aparecem na TV.';
      input.focus();
      return;
    }
    location.hash = `#/c/${code}`;
  };

  root.replaceChildren(
    h(
      'div',
      { class: 'home' },
      h(
        'div',
        { class: 'home-palco' },
        h(
          'section',
          { class: 'home-marca' },
          h('img', { class: 'home-logo', src: './logo-512.png', alt: '' }),
          h(
            'h1',
            {},
            h('img', { class: 'logotipo', src: './logotipo.png', alt: 'angrafight' }),
            h('em', {}, 'Timer'),
          ),
          h('p', {}, 'Rounds, descansos e apitos na TV do tatame. O professor controla tudo pelo celular.'),
        ),
        h(
          'section',
          { class: 'caixa' },
          h('span', { class: 'eyebrow' }, 'Controle pelo celular'),
          h('h2', {}, 'Parear'),
          h('p', { class: 'sub' }, 'Leia o QR code da TV ou digite o código que aparece nela.'),
          h(
            'form',
            { onsubmit: go },
            h('div', { class: 'campo' }, h('label', { for: 'codigo' }, 'Código da TV'), input, err),
            h('button', { class: 'btn btn-primario', type: 'submit' }, 'Controlar timer'),
          ),
          h('div', { class: 'divisor' }, h('span', {}, 'ou use esta tela')),
          h(
            'div',
            { class: 'opcoes' },
            h('a', { class: 'btn btn-secundario', href: '#/tv' }, 'Esta tela é a TV'),
            h('a', { class: 'btn btn-secundario', href: '#/solo' }, 'Modo solo'),
          ),
          h('p', { class: 'home-nota' }, 'Modo solo: um aparelho só, sem celular (ex.: notebook ligado na TV).'),
        ),
      ),
      h(
        'footer',
        { class: 'home-rodape' },
        h('span', {}, 'AngraFight Brazilian Jiu-Jitsu'),
        h('a', { href: '#/app' }, 'Instalar o app na TV'),
        h('span', {}, 'Oss!'),
      ),
    ),
  );
  return () => {};
}
