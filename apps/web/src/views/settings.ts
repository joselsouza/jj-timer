import { formatClock, formatDuration, LIMITS, PRESET_MAP, PRESETS, sanitizeConfig, type Config } from '@jjt/core';
import { h, setText } from '../lib/dom';

// Presets + ajuste fino. Usado no celular (controle) e no modo solo/TV com mouse.
// O ajuste fino edita o preset selecionado: o cartão do preset mostra sempre os
// valores atuais (vindos da TV), e a edição fica salva para as próximas aulas.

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

/** Depois de aplicar, mantém o rascunho na tela até a TV confirmar (evita "piscar" o valor antigo). */
const PENDING_MS = 3000;

const same = (a: Config, b: Config): boolean =>
  a.prepS === b.prepS && a.roundS === b.roundS && a.restS === b.restS && a.rounds === b.rounds;

const resumo = (c: Config): string => `${formatDuration(c.roundS)} × ${c.rounds}`;

export interface SettingsPanel {
  el: HTMLElement;
  /** Atualiza com o estado atual da TV (sem sobrescrever o que o usuário está editando). */
  sync(config: Config, presetId: string | null, presets: Record<string, Config>): void;
}

export function settingsPanel(opts: {
  onPreset: (id: string) => void;
  onApply: (config: Config) => void;
  onRestore: () => void;
}): SettingsPanel {
  let current: Config = PRESETS[0].config;
  let currentPreset: string | null = null;
  let draft: Config = { ...current };
  let dirty = false;
  let pending: { config: Config; until: number } | null = null;

  const cards = PRESETS.map((p) => {
    const detail = h('span', { class: 'preset-detalhe' });
    const tag = h('em', { class: 'preset-tag' }, 'editado');
    const btn = h(
      'button',
      { class: 'preset', type: 'button', 'data-id': p.id, onclick: () => opts.onPreset(p.id) },
      h('strong', {}, p.name),
      detail,
      tag,
    );
    return { id: p.id, btn, detail, tag };
  });

  const alvo = h('p', { class: 'ajuste-alvo' });
  const values: Partial<Record<keyof Config, HTMLElement>> = {};
  const applyBtn = h('button', { class: 'btn btn-primario apply', type: 'button', disabled: true }) as HTMLButtonElement;
  const restoreBtn = h('button', { class: 'restaurar', type: 'button', onclick: () => opts.onRestore() }, 'Restaurar presets originais');

  const change = (f: Field, dir: number): void => {
    draft = sanitizeConfig({ ...draft, [f.key]: draft[f.key] + dir * f.step }, draft);
    dirty = !same(draft, current);
    pending = null;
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
    pending = { config: { ...draft }, until: Date.now() + PENDING_MS };
    dirty = false;
    paint();
  });

  const presetName = (): string | null => PRESETS.find((p) => p.id === currentPreset)?.name ?? null;

  const paint = (): void => {
    for (const f of FIELDS) {
      setText(values[f.key]!, f.time ? formatClock(draft[f.key] * 1000) : String(draft[f.key]));
      values[f.key]!.classList.toggle('alterado', dirty && draft[f.key] !== current[f.key]);
    }
    const nome = presetName();
    setText(alvo, nome ? `Editando o preset ${nome}. Salvo para as próximas aulas.` : 'Configuração personalizada (sem preset).');
    setText(applyBtn, nome ? `Salvar no preset ${nome}` : 'Aplicar ajustes');
    applyBtn.disabled = !dirty;
    applyBtn.classList.toggle('ready', dirty);
  };

  const el = h(
    'section',
    { class: 'settings' },
    h('span', { class: 'eyebrow' }, 'Presets'),
    h('div', { class: 'presets' }, ...cards.map((c) => c.btn)),
    h('span', { class: 'eyebrow' }, 'Ajuste fino'),
    alvo,
    h('div', { class: 'steppers' }, ...rows),
    applyBtn,
    restoreBtn,
  );

  return {
    el,
    sync(config, presetId, presets) {
      // Cartões: valores atuais de cada preset + destaque do selecionado.
      let anyEdited = false;
      for (const c of cards) {
        const pc = presets[c.id] ?? PRESET_MAP[c.id];
        const edited = !same(pc, PRESET_MAP[c.id]);
        anyEdited = anyEdited || edited;
        setText(c.detail, resumo(pc));
        c.btn.classList.toggle('active', c.id === presetId);
        c.btn.classList.toggle('edited', edited);
        c.btn.setAttribute('aria-pressed', c.id === presetId ? 'true' : 'false');
      }
      restoreBtn.style.display = anyEdited ? '' : 'none';

      const changed = !same(config, current) || presetId !== currentPreset;
      current = config;
      currentPreset = presetId;

      if (pending) {
        if (same(config, pending.config) || Date.now() > pending.until) pending = null;
        else return paint(); // aguardando a TV confirmar: mantém o rascunho aplicado
      }
      if (!dirty || changed) {
        draft = { ...config };
        dirty = false;
      }
      paint();
    },
  };
}
