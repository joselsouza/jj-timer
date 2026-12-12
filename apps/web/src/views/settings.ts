import { formatClock, LIMITS, PRESETS, sanitizeConfig, type Config } from '@jjt/core';
import { h, setText } from '../lib/dom';

// Presets + ajuste fino. Usado no celular (controle) e no modo solo/TV com mouse.

interface Field {
  key: keyof Config;
  label: string;
  step: number;
  time: boolean;
}

const FIELDS: Field[] = [
  { key: 'prepS', label: 'Preparação', step: 5, time: true },
  { key: 'roundS', label: 'Round', step: 30, time: true },
  { key: 'restS', label: 'Descanso', step: 15, time: true },
  { key: 'rounds', label: 'Rounds', step: 1, time: false },
];

export interface SettingsPanel {
  el: HTMLElement;
  /** Atualiza com o estado atual (sem sobrescrever o que o usuário está editando). */
  sync(config: Config, presetId: string | null): void;
}

export function settingsPanel(opts: {
  onPreset: (id: string) => void;
  onApply: (config: Config) => void;
}): SettingsPanel {
  let current: Config = PRESETS[0].config;
  let draft: Config = { ...current };
  let dirty = false;

  const presetBtns = PRESETS.map((p) =>
    h(
      'button',
      { class: 'preset', type: 'button', 'data-id': p.id, onclick: () => opts.onPreset(p.id) },
      h('strong', {}, p.name),
      h('span', {}, `${p.config.roundS / 60}min × ${p.config.rounds}`),
    ),
  );

  const values: Partial<Record<keyof Config, HTMLElement>> = {};
  const applyBtn = h('button', { class: 'btn btn-primario apply', type: 'button', disabled: true }, 'Aplicar ajustes') as HTMLButtonElement;

  const change = (f: Field, dir: number): void => {
    draft = sanitizeConfig({ ...draft, [f.key]: draft[f.key] + dir * f.step }, draft);
    dirty = JSON.stringify(draft) !== JSON.stringify(current);
    paint();
  };

  const rows = FIELDS.map((f) => {
    const v = h('output', { class: 'value' });
    values[f.key] = v;
    const lim = LIMITS[f.key];
    return h(
      'div',
      { class: 'stepper' },
      h('span', { class: 'label' }, f.label),
      h('button', { type: 'button', 'aria-label': `Diminuir ${f.label}`, onclick: () => change(f, -1) }, '−'),
      v,
      h('button', { type: 'button', 'aria-label': `Aumentar ${f.label}`, onclick: () => change(f, +1) }, '+'),
      h('small', { class: 'range' }, f.time ? `${formatClock(lim.min * 1000)}–${formatClock(lim.max * 1000)}` : `${lim.min}–${lim.max}`),
    );
  });

  applyBtn.addEventListener('click', () => {
    if (!dirty) return;
    opts.onApply(draft);
    dirty = false;
    paint();
  });

  const paint = (): void => {
    for (const f of FIELDS) setText(values[f.key]!, f.time ? formatClock(draft[f.key] * 1000) : String(draft[f.key]));
    applyBtn.disabled = !dirty;
    applyBtn.classList.toggle('ready', dirty);
  };

  const el = h(
    'section',
    { class: 'settings' },
    h('span', { class: 'eyebrow' }, 'Presets'),
    h('div', { class: 'presets' }, ...presetBtns),
    h('span', { class: 'eyebrow' }, 'Ajuste fino'),
    h('div', { class: 'steppers' }, ...rows),
    applyBtn,
  );

  return {
    el,
    sync(config, presetId) {
      for (const b of presetBtns) b.classList.toggle('active', b.getAttribute('data-id') === presetId);
      const changed = JSON.stringify(config) !== JSON.stringify(current);
      current = config;
      if (!dirty || changed) {
        draft = { ...config };
        dirty = false;
      }
      paint();
    },
  };
}
