import { h, setText } from '../lib/dom';
import { publicUrl } from '../lib/env';

// Página /#/app: como instalar o app AngraFight na TV (Fire TV / Google TV /
// Android TV) usando o app Downloader, sem loja.

interface AppInfo {
  versionName: string;
  versionCode: number;
  bytes: number;
  sha256: string;
  builtAt: string;
}

const host = (): string => publicUrl().replace(/^https?:\/\//, '').replace(/\/$/, '');

function passo(n: number, titulo: string, ...corpo: (Node | string)[]): HTMLElement {
  return h('li', { class: 'passo' }, h('span', { class: 'passo-n' }, String(n).padStart(2, '0')), h('div', {}, h('h3', {}, titulo), ...corpo));
}

const p = (...c: (Node | string)[]): HTMLElement => h('p', {}, ...c);
const b = (t: string): HTMLElement => h('strong', {}, t);

export function mountAppInstall(root: HTMLElement): () => void {
  const apkUrl = `${host()}/app.apk`;
  const versao = h('span', { class: 'app-meta-valor' }, '…');
  const tamanho = h('span', { class: 'app-meta-valor' }, '…');
  const hash = h('code', { class: 'app-hash' }, '…');

  root.replaceChildren(
    h(
      'div',
      { class: 'pagina' },
      h(
        'header',
        { class: 'topbar' },
        h('a', { href: '#/', class: 'marca' }, h('img', { src: './logo-192.png', alt: '' }), h('img', { class: 'logotipo', src: './logotipo.png', alt: 'angrafight' })),
      ),
      h(
        'main',
        { class: 'pagina-corpo' },
        h('span', { class: 'eyebrow' }, 'App para TV'),
        h('h1', {}, 'AngraFight na TV'),
        h(
          'p',
          { class: 'lead' },
          'Instale o timer direto na TV com Fire TV Stick, Google TV, Android TV ou TV Box Android. ',
          'Ele aparece na tela inicial com a logo da academia e abre direto no timer.',
        ),

        h(
          'section',
          { class: 'caixa app-download' },
          h('span', { class: 'eyebrow' }, 'Endereço para digitar na TV'),
          h('div', { class: 'app-url' }, apkUrl),
          h(
            'div',
            { class: 'app-meta' },
            h('div', {}, h('span', { class: 'app-meta-rotulo' }, 'Versão'), versao),
            h('div', {}, h('span', { class: 'app-meta-rotulo' }, 'Tamanho'), tamanho),
          ),
          h('a', { class: 'btn btn-primario', href: './app.apk', download: 'AngraFight-TV.apk' }, 'Baixar APK'),
          h('p', { class: 'app-hash-linha' }, 'SHA-256: ', hash),
        ),

        h('span', { class: 'eyebrow secao' }, 'Passo a passo com o Downloader'),
        h(
          'ol',
          { class: 'passos' },
          passo(
            1,
            'Instale o app Downloader',
            p('Na loja da TV, busque ', b('Downloader'), ' (ícone laranja, da AFTVnews) e instale. É gratuito.'),
            p('Fire TV: Amazon Appstore. Google TV e Android TV: Google Play.'),
          ),
          passo(
            2,
            'Permita instalar apps pelo Downloader',
            p(b('Fire TV: '), 'Configurações › Minha Fire TV › Opções do desenvolvedor › Instalar apps desconhecidos › Downloader: ', b('Ativado'), '.'),
            p(
              'Se "Opções do desenvolvedor" não aparecer: Configurações › Minha Fire TV › Sobre › aperte OK ',
              b('7 vezes'),
              ' sobre o nome do aparelho.',
            ),
            p(
              b('Google TV / Android TV: '),
              'Configurações › Sistema › Sobre › aperte OK ',
              b('7 vezes'),
              ' em "Build do sistema operacional" para virar desenvolvedor. Depois: Configurações › Apps › Segurança e restrições › Fontes desconhecidas › Downloader: ',
              b('Ativado'),
              '.',
            ),
            h('p', { class: 'nota' }, 'Os nomes dos menus mudam um pouco de um modelo para outro.'),
          ),
          passo(3, 'Digite o endereço', p('Abra o Downloader, selecione o campo de endereço e digite:'), h('div', { class: 'app-url pequeno' }, apkUrl), p('Aperte ', b('Go'), '. O download começa sozinho.')),
          passo(4, 'Instale e abra', p('Na tela que aparecer, escolha ', b('Instalar'), ' e depois ', b('Abrir'), '. Pode apagar o arquivo baixado quando o Downloader perguntar.')),
          passo(
            5,
            'Use no dia a dia',
            p('O AngraFight fica em ', b('Apps'), ' na tela inicial (dá para adicionar aos favoritos). Ao abrir, a TV mostra o QR code: leia com o celular para controlar o timer.'),
            p('Para atualizar, repita o passo 3. A nova versão instala por cima e mantém os presets da academia.'),
          ),
        ),

        h(
          'section',
          { class: 'caixa app-alternativa' },
          h('span', { class: 'eyebrow' }, 'Sem instalar nada'),
          p('Em qualquer TV com navegador (Samsung, LG, etc.), abra:'),
          h('a', { class: 'app-url pequeno', href: '#/tv' }, `${host()}/#/tv`),
          h('p', { class: 'nota' }, 'No navegador, aperte OK uma vez para liberar o som.'),
        ),
      ),
      h('footer', { class: 'home-rodape pagina-rodape' }, h('span', {}, 'AngraFight Brazilian Jiu-Jitsu'), h('span', {}, 'Oss!')),
    ),
  );

  let vivo = true;
  fetch('./app.json', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<AppInfo>) : Promise.reject(new Error(String(r.status)))))
    .then((info) => {
      if (!vivo) return;
      setText(versao, `${info.versionName} (${info.versionCode})`);
      setText(tamanho, `${(info.bytes / 1048576).toFixed(1).replace('.', ',')} MB`);
      setText(hash, info.sha256);
    })
    .catch(() => {
      if (!vivo) return;
      setText(versao, 'indisponível');
      setText(tamanho, '—');
      setText(hash, '—');
    });

  return () => {
    vivo = false;
  };
}
