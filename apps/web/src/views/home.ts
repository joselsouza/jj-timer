import { h } from '../lib/dom';

// Página inicial no padrão visual do gestao.angrafight.com.br (tela de login).

export function mountHome(root: HTMLElement): () => void {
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
          h(
            'p',
            { class: 'sub' },
            'O QR code aparece na tela da TV: abra o timer nela com "Esta tela é a TV" e aponte a câmera do celular para o QR. Por segurança, ele muda a cada 24 horas.',
          ),
          h('div', { class: 'divisor' }, h('span', {}, 'abrir nesta tela')),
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
