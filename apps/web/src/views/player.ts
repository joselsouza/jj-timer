import {
  apply,
  currentStep,
  formatClock,
  initialState,
  PRESETS,
  remaining,
  snapshot,
  tick,
  type Command,
  type ServerMsg,
  type TimerEvent,
  type TimerState,
} from '@jjt/core';
import qrcode from 'qrcode-generator';
import { audioReady, sounds, unlock } from '../lib/audio';
import { connect, type Conn, type ConnStatus } from '../lib/conn';
import { h, setText } from '../lib/dom';
import { icon, type IconName } from '../lib/icons';
import { controllerLink, linkIsLocalOnly } from '../lib/env';
import { actionFor, registerTvKeys, type Action } from '../lib/keys';
import { fullscreenSupported, installWakeLock, toggleFullscreen } from '../lib/screen';
import { loadPair, loadRoom, loadSaved, newPair, saveSaved } from '../lib/storage';
import { settingsPanel } from './settings';

// A tela grande. É a DONA do relógio: aplica comandos (teclado, controle remoto,
// mouse ou celular via relay) e transmite o estado para os celulares.

const LABEL: Record<string, string> = {
  idle: 'PRONTO',
  prep: 'PREPARAÇÃO',
  round: 'ROUND',
  rest: 'DESCANSO',
  done: 'FIM',
};

const VALID_CMDS = new Set(['start', 'pause', 'toggle', 'reset', 'next', 'prev', 'setConfig', 'preset', 'restorePresets']);
const HOLD_RESET_MS = 1200;

export function mountPlayer(root: HTMLElement, mode: 'tv' | 'solo'): () => void {
  const saved = loadSaved();
  let state: TimerState = initialState(saved.config, saved.presetId, saved.presets);
  let lastBeepSec = -1;
  let lastPhaseKey = '';

  // ---------- DOM ----------
  const label = h('div', { class: 'phase-label' });
  const paused = h('div', { class: 'paused-badge' }, 'PAUSADO');
  const clock = h('div', { class: 'clock' });
  const sub = h('div', { class: 'sub' });
  const toast = h('div', { class: 'toast' });
  const audioHint = h('div', { class: 'audio-hint' }, 'Aperte OK ou toque na tela para ativar o som');
  const hint = h(
    'div',
    { class: 'key-hint' },
    'OK / Espaço: iniciar ou pausar   setas laterais: fases   setas cima/baixo: presets   segurar OK: reiniciar',
  );

  // Pareamento (só no modo TV): só pelo QR code, que muda a cada 24 h.
  const room = loadRoom();
  let pair = loadPair();
  const dot = h('span', { class: 'dot' });
  const connectedName = h('strong', { class: 'pair-connected-name' });
  let showQr = false;
  let lastNames = 0; // celulares conectados
  const setShowQr = (on: boolean): void => {
    showQr = on;
    screen.classList.toggle('show-qr', on);
  };
  const miniName = h('span', { class: 'mini-connected-name' });
  const drawQr = (): void => {
    const qr = qrcode(0, 'M');
    qr.addData(controllerLink(room.code, pair.token));
    qr.make();
    const svg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    screen.querySelectorAll('.qr').forEach((el) => (el.innerHTML = svg));
  };
  const pairing =
    mode === 'tv'
      ? h(
          'aside',
          { class: 'pairing' },
          h('div', { class: 'qr' }),
          h(
            'div',
            { class: 'pair-text' },
            h('span', { class: 'eyebrow pair-title' }, 'Controle pelo celular'),
            // Com celular conectado o QR some e fica "Conectado a <aparelho>".
            h('div', { class: 'pair-connected' }, h('span', { class: 'pair-connected-label' }, 'Conectado a'), connectedName),
            h('div', { class: 'pair-hint' }, 'Aponte a câmera do celular. O QR code muda a cada 24 horas.'),
            h('div', { class: 'pair-status' }, dot, h('span', { class: 'pair-status-text' }, 'conectando…')),
            h('a', { class: 'btn btn-secundario pair-solo', href: '#/solo' }, 'Modo solo (sem celular)'),
            h(
              'button',
              { class: 'btn btn-secundario pair-another', type: 'button', onclick: () => setShowQr(true) },
              'Conectar outro celular',
            ),
            linkIsLocalOnly()
              ? h('div', { class: 'pair-warn' }, 'Abra esta página pelo IP da rede (não "localhost") para o celular conseguir acessar.')
              : null,
          ),
        )
      : null;
  // Durante o treino o cartão some: fica um QR pequeno no canto para quem chegar depois.
  // Com celular conectado, no lugar do QR pequeno fica o nome do aparelho.
  const miniQr =
    mode === 'tv'
      ? h(
          'div',
          { class: 'mini-qr' },
          h('div', { class: 'qr' }),
          h('div', { class: 'mini-qr-status' }, dot.cloneNode()),
          h('div', { class: 'mini-connected' }, dot.cloneNode(), miniName),
        )
      : null;

  // Barra de controles para mouse/toque (aparece ao mexer o mouse ou tocar)
  const panel = settingsPanel({
    onPreset: (id) => dispatch({ t: 'preset', id }),
    onApply: (config) => dispatch({ t: 'setConfig', config }),
    onRestore: () => dispatch({ t: 'restorePresets' }),
  });
  const drawer = h('div', { class: 'drawer' }, h('button', { class: 'drawer-close', type: 'button', onclick: () => showDrawer(false), 'aria-label': 'Fechar' }, icon('close')), panel.el);
  const btn = (name: IconName, title: string, fn: () => void): HTMLElement =>
    h('button', { type: 'button', title, 'aria-label': title, onclick: (e: Event) => (e.stopPropagation(), fn()) }, icon(name));
  const playBtn = btn('play', 'Iniciar/pausar (Espaço)', () => dispatch({ t: 'toggle' }));
  const bar = h(
    'nav',
    { class: 'bar' },
    btn('prev', 'Fase anterior (seta esquerda)', () => dispatch({ t: 'prev' })),
    playBtn,
    btn('next', 'Próxima fase (seta direita)', () => dispatch({ t: 'next' })),
    btn('reset', 'Reiniciar (R)', () => dispatch({ t: 'reset' })),
    btn('settings', 'Ajustes', () => showDrawer(true)),
    fullscreenSupported() ? btn('fullscreen', 'Tela cheia (F)', toggleFullscreen) : null,
    mode === 'solo' ? btn('phone', 'Controlar pelo celular (mostra o QR code)', () => (location.hash = '#/tv')) : null,
  );

  const logo = h('img', { class: 'brand-logo', src: './logo-512.png', alt: 'AngraFight' });

  const screen = h(
    'main',
    { class: `player mode-${mode}` },
    logo,
    h('div', { class: 'stage' }, label, clock, sub, paused),
    pairing,
    miniQr,
    hint,
    audioHint,
    toast,
    bar,
    drawer,
  );
  root.replaceChildren(screen);
  if (mode === 'tv') drawQr();

  // ---------- Lógica ----------
  const persist = (): void => saveSaved({ config: state.config, presetId: state.presetId, presets: state.presets });

  const onEvents = (events: TimerEvent[]): void => {
    if (state.status !== 'running' && state.status !== 'done') return;
    for (const ev of events) {
      if (ev.type === 'done') sounds.done();
      else if (ev.to.phase === 'round') sounds.roundStart();
      else if (ev.to.phase === 'rest') sounds.roundEnd();
      else if (ev.to.phase === 'prep') sounds.prepStart();
    }
  };

  const dispatch = (cmd: Command): void => {
    const prevSeq = state.seq;
    const r = apply(state, cmd, Date.now());
    state = r.state;
    onEvents(r.events);
    if (cmd.t === 'setConfig' || cmd.t === 'preset' || cmd.t === 'restorePresets') {
      persist();
      const p = PRESETS.find((x) => x.id === state.presetId);
      const resumo = `${state.config.rounds} × ${formatClock(state.config.roundS * 1000)}`;
      if (cmd.t === 'restorePresets') flash('Presets originais restaurados');
      else if (cmd.t === 'setConfig') flash(p ? `${p.name} atualizado · ${resumo}` : `Personalizado · ${resumo}`);
      else flash(p ? `${p.name} · ${resumo}` : resumo);
    }
    if (state.seq !== prevSeq) {
      broadcast();
      render();
    }
  };

  let toastTimer: number | undefined;
  const flash = (msg: string): void => {
    setText(toast, msg);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
  };

  const cyclePreset = (dir: number): void => {
    if (state.status === 'running') return flash('Pause para trocar o preset');
    const i = PRESETS.findIndex((p) => p.id === state.presetId);
    const next = PRESETS[(i + dir + PRESETS.length) % PRESETS.length];
    dispatch({ t: 'preset', id: next.id });
  };

  const render = (): void => {
    const now = Date.now();
    const step = currentStep(state);
    const phaseKey = state.status === 'idle' || state.status === 'done' ? state.status : step!.phase;
    const ms = remaining(state, now);

    if (phaseKey !== lastPhaseKey) {
      screen.className = `player mode-${mode} phase-${phaseKey}`;
      // className zera tudo: recoloca o estado do pareamento.
      screen.classList.toggle('has-controller', lastNames > 0);
      screen.classList.toggle('show-qr', showQr);
      setText(label, LABEL[phaseKey]);
      lastPhaseKey = phaseKey;
    }
    screen.classList.toggle('is-paused', state.status === 'paused');
    screen.classList.toggle('is-running', state.status === 'running');
    setText(clock, formatClock(ms));
    const playIcon: IconName = state.status === 'running' ? 'pause' : 'play';
    if (playBtn.dataset.icon !== playIcon) {
      playBtn.dataset.icon = playIcon;
      playBtn.replaceChildren(icon(playIcon));
    }

    const { rounds } = state.config;
    if (state.status === 'idle') {
      const p = PRESETS.find((x) => x.id === state.presetId);
      setText(sub, `${p ? p.name + ' · ' : ''}${rounds} rounds de ${formatClock(state.config.roundS * 1000)}`);
    } else if (state.status === 'done') {
      setText(sub, `${rounds} rounds concluídos`);
    } else if (step!.phase === 'rest') {
      setText(sub, `Próximo: Round ${step!.round} de ${rounds}`);
    } else {
      setText(sub, `Round ${step!.round} de ${rounds}`);
    }
    audioHint.classList.toggle('show', !audioReady());
    panel.sync(state.config, state.presetId, state.presets);

    // Bipes nos últimos 3 segundos de cada fase
    const sec = Math.ceil(ms / 1000);
    if (state.status === 'running' && sec >= 1 && sec <= 3 && sec !== lastBeepSec) {
      lastBeepSec = sec;
      sounds.countdown();
    } else if (sec > 3) {
      lastBeepSec = -1;
    }
  };

  // Laço: setInterval (e não requestAnimationFrame) para continuar apitando
  // mesmo se a aba perder o foco. O tempo vem de Date.now(), então não acumula erro.
  const loop = window.setInterval(() => {
    const r = tick(state, Date.now());
    if (r.state !== state) {
      state = r.state;
      onEvents(r.events);
      broadcast();
    }
    render();
  }, 100);

  // ---------- Relay ----------
  let conn: Conn | null = null;
  const seenCmd: string[] = [];
  const broadcast = (): void => {
    conn?.send({ type: 'state', snap: snapshot(state, Date.now()) });
  };
  const setConn = (s: ConnStatus): void => {
    const txt = s === 'open' ? 'online' : s === 'connecting' ? 'conectando…' : 'sem conexão — o timer segue funcionando';
    screen.querySelectorAll('.dot').forEach((d) => (d.className = `dot ${s}`));
    const t = screen.querySelector('.pair-status-text');
    if (t) setText(t, txt);
    if (s === 'open') {
      conn?.send({ type: 'pair', token: pair.token, exp: pair.exp });
      broadcast();
    }
  };
  // QR vencido: gera outro, e o relay desconecta os celulares do QR anterior.
  // Não troca no meio de um treino (rodando ou pausado) para não derrubar o professor.
  const rotatePair = (): void => {
    if (Date.now() < pair.exp || state.status === 'running' || state.status === 'paused') return;
    pair = newPair();
    drawQr();
    conn?.send({ type: 'pair', token: pair.token, exp: pair.exp });
  };
  let heartbeat: number | undefined;
  let pairCheck: number | undefined;
  if (mode === 'tv') {
    conn = connect(room.code, 'tv', {
      key: room.key,
      onStatus: setConn,
      onMessage: (m: ServerMsg) => {
        if (m.type === 'cmd' && m.cmd && VALID_CMDS.has(m.cmd.t)) {
          if (seenCmd.includes(m.id)) return;
          seenCmd.push(m.id);
          if (seenCmd.length > 50) seenCmd.shift();
          dispatch(m.cmd);
        } else if (m.type === 'presence') {
          const names = m.names ?? Array.from({ length: m.controllers }, () => 'Celular');
          screen.classList.toggle('has-controller', names.length > 0);
          // Celular novo entrou ou saiu: esconde de novo o QR aberto por "Conectar outro celular".
          if (names.length !== lastNames) setShowQr(false);
          lastNames = names.length;
          setText(connectedName, joinNames(names));
          setText(miniName, joinNames(names));
        }
      },
    });
    heartbeat = window.setInterval(broadcast, 1000);
    pairCheck = window.setInterval(rotatePair, 30000);
  }

  // ---------- Entrada: teclado / controle remoto ----------
  let holdTimer: number | undefined;
  let holdFired = false;
  let okDown = false;

  const act = (a: Action): void => {
    switch (a) {
      case 'toggle':
        return dispatch({ t: 'toggle' });
      case 'next':
        return dispatch({ t: 'next' });
      case 'prev':
        return dispatch({ t: 'prev' });
      case 'reset':
        dispatch({ t: 'reset' });
        return flash('Reiniciado');
      case 'presetUp':
        return cyclePreset(-1);
      case 'presetDown':
        return cyclePreset(1);
      case 'fullscreen':
        return toggleFullscreen();
      case 'back':
        if (drawer.classList.contains('open')) return showDrawer(false);
        return exitApp();
      case 'ok':
        return;
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    void unlock().then(render);
    const a = actionFor(e);
    if (!a) return;
    // Dentro do painel de ajustes as setas/OK navegam pelos botões normalmente.
    if (drawer.classList.contains('open') && a !== 'back') return;
    e.preventDefault();
    if (a === 'ok') {
      // OK: toque curto = iniciar/pausar; segurar = reiniciar.
      if (e.repeat || okDown) return;
      okDown = true;
      holdFired = false;
      holdTimer = window.setTimeout(() => {
        holdFired = true;
        act('reset');
      }, HOLD_RESET_MS);
      return;
    }
    if (e.repeat && a !== 'next' && a !== 'prev') return;
    act(a);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (actionFor(e) !== 'ok' || !okDown) return;
    okDown = false;
    clearTimeout(holdTimer);
    if (!holdFired && !drawer.classList.contains('open')) dispatch({ t: 'toggle' });
  };

  let barTimer: number | undefined;
  const onPointer = (): void => {
    void unlock().then(render);
    screen.classList.add('show-bar');
    clearTimeout(barTimer);
    barTimer = window.setTimeout(() => screen.classList.remove('show-bar'), 3500);
  };

  const showDrawer = (open: boolean): void => {
    drawer.classList.toggle('open', open);
    if (open) (drawer.querySelector('.preset') as HTMLElement | null)?.focus();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  screen.addEventListener('pointermove', onPointer);
  screen.addEventListener('pointerdown', onPointer);
  registerTvKeys();
  installWakeLock();
  render();

  return () => {
    clearInterval(loop);
    clearInterval(heartbeat);
    clearInterval(pairCheck);
    conn?.close();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}

/** "iPhone", "iPhone e Pixel 7", "iPhone, Pixel 7 e mais 2". */
function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(' e ');
  return `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
}

function exitApp(): void {
  const w = window as unknown as {
    tizen?: { application?: { getCurrentApplication: () => { exit: () => void } } };
    webOS?: { platformBack?: () => void };
  };
  try {
    if (w.tizen?.application) return w.tizen.application.getCurrentApplication().exit();
    if (w.webOS?.platformBack) return w.webOS.platformBack();
  } catch {
    /* navegador comum: não faz nada */
  }
}
