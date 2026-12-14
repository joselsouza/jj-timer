import { formatClock, PRESET_MAP, PRESETS, type Command, type ServerMsg, type Snapshot } from '@jjt/core';
import { connect, type ConnStatus } from '../lib/conn';
import { deviceName } from '../lib/device';
import { h, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { uid } from '../lib/storage';
import { settingsPanel } from './settings';

// Controle no celular: espelho do relógio + botões grandes + presets/ajustes.
// Não conta tempo por conta própria: interpola a partir do último estado da TV.

const LABEL: Record<string, string> = { idle: 'Pronto', prep: 'Preparação', round: 'Round', rest: 'Descanso', done: 'Fim' };

export function mountController(root: HTMLElement, code: string, token: string): () => void {
  let snap: Snapshot | null = null;
  let receivedAt = 0;
  let tvOnline = false;
  let connStatus: ConnStatus = 'connecting';
  let lastPhaseKey = '';

  const status = h('div', { class: 'ctl-status' });
  const label = h('div', { class: 'm-label' });
  const clock = h('div', { class: 'm-clock' }, '--:--');
  const sub = h('div', { class: 'm-sub' });
  const mirror = h('section', { class: 'mirror phase-idle' }, label, clock, sub);

  const send = (cmd: Command): void => {
    if (!ok()) return;
    conn.send({ type: 'cmd', id: uid(), cmd });
    navigator.vibrate?.(15);
  };
  const ok = (): boolean => connStatus === 'open' && tvOnline;

  const confirmRestart = (): boolean =>
    !snap || snap.status === 'idle' || snap.status === 'done' || confirm('Isso reinicia o treino em andamento. Continuar?');

  const toggleBtn = h('button', { class: 'btn btn-primario big toggle', type: 'button', onclick: () => send({ t: 'toggle' }) }, 'Iniciar');
  const controls = h(
    'section',
    { class: 'controls' },
    toggleBtn,
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => send({ t: 'prev' }) }, icon('prev'), 'Anterior'),
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => confirmRestart() && send({ t: 'reset' }) }, icon('reset'), 'Reiniciar'),
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => send({ t: 'next' }) }, 'Próxima', icon('next')),
    ),
  );

  const panel = settingsPanel({
    onPreset: (id) => confirmRestart() && send({ t: 'preset', id }),
    onApply: (config) => confirmRestart() && send({ t: 'setConfig', config }),
    onRestore: () => confirmRestart() && send({ t: 'restorePresets' }),
  });

  const screen = h(
    'main',
    { class: 'controller' },
    h(
      'header',
      { class: 'topbar' },
      h('a', { href: '#/', class: 'marca' }, h('img', { src: './logo-192.png', alt: '' }), h('img', { class: 'logotipo', src: './logotipo.png', alt: 'angrafight' })),
      status,
    ),
    h('div', { class: 'ctl-titulo' }, h('span', { class: 'eyebrow' }, `Sala ${code}`), h('h1', {}, 'Controle')),
    mirror,
    controls,
    panel.el,
  );
  root.replaceChildren(screen);

  const render = (): void => {
    const txt =
      connStatus !== 'open' ? 'Conectando…' : !tvOnline ? 'TV desconectada' : 'Conectado';
    setText(status, txt);
    status.className = `ctl-status ${connStatus !== 'open' ? 'connecting' : tvOnline ? 'open' : 'closed'}`;
    screen.classList.toggle('disabled', !ok());

    if (!snap) return;
    const key = snap.status === 'idle' || snap.status === 'done' ? snap.status : snap.phase ?? 'idle';
    if (key !== lastPhaseKey) {
      mirror.className = `mirror phase-${key}`;
      setText(label, LABEL[key]);
      if (lastPhaseKey) navigator.vibrate?.([120, 60, 120]);
      lastPhaseKey = key;
    }
    const ms = snap.status === 'running' ? Math.max(0, snap.remainingMs - (Date.now() - receivedAt)) : snap.remainingMs;
    setText(clock, formatClock(ms));
    const p = PRESETS.find((x) => x.id === snap!.presetId);
    setText(
      sub,
      snap.status === 'idle'
        ? `${p ? p.name + ' · ' : ''}${snap.rounds} × ${formatClock(snap.config.roundS * 1000)}`
        : snap.status === 'done'
          ? `${snap.rounds} rounds concluídos`
          : `${snap.phase === 'rest' ? 'Próximo: ' : ''}Round ${snap.round} de ${snap.rounds}${snap.status === 'paused' ? ' · pausado' : ''}`,
    );
    setText(toggleBtn, snap.status === 'running' ? 'Pausar' : snap.status === 'paused' ? 'Continuar' : 'Iniciar');
    toggleBtn.classList.toggle('running', snap.status === 'running');
    panel.sync(snap.config, snap.presetId, snap.presets ?? PRESET_MAP);
  };

  // QR vencido (a TV gera outro a cada 24 h) ou link antigo: para de reconectar e pede o QR novo.
  let expired = false;
  const showExpired = (): void => {
    expired = true;
    clearInterval(loop);
    conn.close();
    navigator.vibrate?.(200);
    screen.classList.remove('disabled');
    screen.replaceChildren(
      screen.firstChild!, // topbar
      h('div', { class: 'ctl-titulo' }, h('span', { class: 'eyebrow' }, 'Controle'), h('h1', {}, 'QR code expirado')),
      h(
        'section',
        { class: 'ctl-expirado' },
        h('p', {}, 'O QR code da TV muda a cada 24 horas. Leia o QR code que está na TV agora com a câmera do celular para voltar a controlar o timer.'),
      ),
    );
    setText(status, 'Desconectado');
    status.className = 'ctl-status closed';
  };

  const conn = connect(code, 'ctl', {
    token,
    onStatus: (s) => {
      if (expired) return;
      connStatus = s;
      // A TV mostra "Conectado a <aparelho>".
      if (s === 'open') void deviceName().then((name) => conn.send({ type: 'name', name }));
      if (s !== 'open') tvOnline = false;
      render();
    },
    onMessage: (m: ServerMsg) => {
      if (m.type === 'hello') {
        tvOnline = m.tvOnline;
        if (m.snap) {
          snap = m.snap;
          receivedAt = Date.now();
        }
      } else if (m.type === 'presence') {
        tvOnline = m.tvOnline;
      } else if (m.type === 'state') {
        // WebSocket entrega em ordem e só a TV publica estado: o último é sempre o válido.
        snap = m.snap;
        receivedAt = Date.now();
      } else if (m.type === 'error' && m.code === 'expired') {
        return showExpired();
      } else if (m.type === 'error' && m.code === 'tv_offline') {
        tvOnline = false;
      }
      render();
    },
  });

  const loop = window.setInterval(render, 200);
  render();
  return () => {
    clearInterval(loop);
    conn.close();
  };
}
