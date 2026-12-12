// Máquina de estados do timer. Pura: nenhuma função lê o relógio sozinha,
// o "agora" (epoch ms) sempre entra como parâmetro. Isso deixa tudo testável
// e igual em qualquer plataforma (TV, celular, Roku via porte, etc.).

import { PRESET_MAP } from './presets';

export type Phase = 'prep' | 'round' | 'rest';
export type Status = 'idle' | 'running' | 'paused' | 'done';

export interface Config {
  prepS: number;
  roundS: number;
  restS: number;
  rounds: number;
}

export interface Step {
  phase: Phase;
  round: number; // 1..rounds (na preparação = 1)
  durationMs: number;
}

export interface TimerState {
  status: Status;
  idx: number; // índice do passo atual em sequence(config)
  endsAt: number | null; // epoch ms, só quando running
  remainingMs: number; // vale quando idle/paused/done
  config: Config;
  presetId: string | null;
  /** Valores atuais de cada preset (o ajuste fino edita o preset selecionado). */
  presets: Record<string, Config>;
  seq: number; // incrementa a cada mudança de estado
}

export type Command =
  | { t: 'start' }
  | { t: 'pause' }
  | { t: 'toggle' }
  | { t: 'reset' }
  | { t: 'next' }
  | { t: 'prev' }
  | { t: 'setConfig'; config: Config }
  | { t: 'preset'; id: string }
  | { t: 'restorePresets' };

export type TimerEvent =
  | { type: 'phase'; from: Step | null; to: Step }
  | { type: 'done' };

export const LIMITS = {
  prepS: { min: 0, max: 600 },
  roundS: { min: 10, max: 3600 },
  restS: { min: 0, max: 1800 },
  rounds: { min: 1, max: 99 },
} as const;

export function sanitizeConfig(c: Partial<Config> | null | undefined, fallback: Config): Config {
  const pick = (k: keyof Config): number => {
    const v = Number(c?.[k]);
    const n = Number.isFinite(v) ? Math.round(v) : fallback[k];
    return Math.min(LIMITS[k].max, Math.max(LIMITS[k].min, n));
  };
  return { prepS: pick('prepS'), roundS: pick('roundS'), restS: pick('restS'), rounds: pick('rounds') };
}

/** Sequência completa: prep → round 1 → rest → round 2 → … → round N (sem descanso no fim). */
export function sequence(c: Config): Step[] {
  const steps: Step[] = [];
  if (c.prepS > 0) steps.push({ phase: 'prep', round: 1, durationMs: c.prepS * 1000 });
  for (let r = 1; r <= c.rounds; r++) {
    steps.push({ phase: 'round', round: r, durationMs: c.roundS * 1000 });
    if (r < c.rounds && c.restS > 0) steps.push({ phase: 'rest', round: r + 1, durationMs: c.restS * 1000 });
  }
  return steps;
}

export function initialState(
  config: Config,
  presetId: string | null = null,
  presets: Record<string, Config> = PRESET_MAP,
): TimerState {
  return { status: 'idle', idx: 0, endsAt: null, remainingMs: config.roundS * 1000, config, presetId, presets, seq: 0 };
}

export function currentStep(s: TimerState): Step | null {
  if (s.status === 'idle' || s.status === 'done') return null;
  return sequence(s.config)[s.idx] ?? null;
}

export function remaining(s: TimerState, now: number): number {
  if (s.status === 'running' && s.endsAt !== null) return Math.max(0, s.endsAt - now);
  return s.remainingMs;
}

interface Result {
  state: TimerState;
  events: TimerEvent[];
}

const bump = (s: TimerState, patch: Partial<TimerState>): TimerState => ({ ...s, ...patch, seq: s.seq + 1 });
const fresh = (
  config: Config,
  presetId: string | null,
  prev: TimerState,
  presets: Record<string, Config> = prev.presets,
): TimerState => ({
  ...initialState(config, presetId, presets),
  seq: prev.seq + 1,
});

function enter(s: TimerState, idx: number, now: number, running: boolean, events: TimerEvent[]): TimerState {
  const steps = sequence(s.config);
  const from = currentStep(s);
  if (idx >= steps.length) {
    events.push({ type: 'done' });
    return bump(s, { status: 'done', idx: steps.length - 1, endsAt: null, remainingMs: 0 });
  }
  const step = steps[idx];
  events.push({ type: 'phase', from, to: step });
  return bump(s, {
    status: running ? 'running' : 'paused',
    idx,
    endsAt: running ? now + step.durationMs : null,
    remainingMs: step.durationMs,
  });
}

/** Avança o tempo. Se várias fases venceram (ex.: aba congelada), avança todas mantendo o compasso. */
export function tick(s: TimerState, now: number): Result {
  const events: TimerEvent[] = [];
  let state = s;
  let guard = 0;
  while (state.status === 'running' && state.endsAt !== null && now >= state.endsAt && guard++ < 500) {
    const overshoot = now - state.endsAt;
    state = enter(state, state.idx + 1, now - overshoot, true, events);
  }
  return { state, events };
}

export function apply(s: TimerState, cmd: Command, now: number): Result {
  const events: TimerEvent[] = [];
  switch (cmd.t) {
    case 'start':
      if (s.status === 'idle' || s.status === 'done') return { state: enter({ ...s, status: 'idle' }, 0, now, true, events), events };
      if (s.status === 'paused') return { state: bump(s, { status: 'running', endsAt: now + s.remainingMs }), events };
      return { state: s, events };
    case 'pause':
      if (s.status !== 'running') return { state: s, events };
      return { state: bump(s, { status: 'paused', endsAt: null, remainingMs: remaining(s, now) }), events };
    case 'toggle':
      return apply(s, { t: s.status === 'running' ? 'pause' : 'start' }, now);
    case 'reset':
      return { state: fresh(s.config, s.presetId, s), events };
    case 'next':
      if (s.status === 'idle') return apply(s, { t: 'start' }, now);
      if (s.status === 'done') return { state: s, events };
      return { state: enter(s, s.idx + 1, now, s.status === 'running', events), events };
    case 'prev': {
      if (s.status === 'idle') return { state: s, events };
      const steps = sequence(s.config);
      if (s.status === 'done') return { state: enter({ ...s, status: 'paused' }, steps.length - 1, now, false, events), events };
      const elapsed = steps[s.idx].durationMs - remaining(s, now);
      // Mais de 3 s dentro da fase: reinicia a fase. Senão: volta para a anterior.
      const target = elapsed > 3000 || s.idx === 0 ? s.idx : s.idx - 1;
      return { state: enter(s, target, now, s.status === 'running', events), events };
    }
    case 'setConfig': {
      const config = sanitizeConfig(cmd.config, s.config);
      // Com um preset selecionado, o ajuste fino salva no próprio preset.
      if (s.presetId && s.presets[s.presetId]) {
        return { state: fresh(config, s.presetId, s, { ...s.presets, [s.presetId]: config }), events };
      }
      return { state: fresh(config, null, s), events };
    }
    case 'preset': {
      const config = s.presets[cmd.id];
      if (!config) return { state: s, events };
      return { state: fresh(config, cmd.id, s), events };
    }
    case 'restorePresets': {
      const config = s.presetId && PRESET_MAP[s.presetId] ? PRESET_MAP[s.presetId] : s.config;
      return { state: fresh(config, s.presetId, s, PRESET_MAP), events };
    }
  }
}

/** Visão serializável enviada da TV para os celulares. */
export interface Snapshot {
  status: Status;
  phase: Phase | null;
  round: number;
  rounds: number;
  remainingMs: number;
  config: Config;
  presetId: string | null;
  presets: Record<string, Config>;
  seq: number;
}

export function snapshot(s: TimerState, now: number): Snapshot {
  const step = currentStep(s);
  return {
    status: s.status,
    phase: step?.phase ?? null,
    round: s.status === 'done' ? s.config.rounds : step?.round ?? 1,
    rounds: s.config.rounds,
    remainingMs: remaining(s, now),
    config: s.config,
    presetId: s.presetId,
    presets: s.presets,
    seq: s.seq,
  };
}

/** Duração curta para rótulos: 180 → "3min", 210 → "3:30", 45 → "45s". */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}min` : `${m}:${s < 10 ? '0' : ''}${s}`;
}

/** Saneia presets salvos: mantém só os conhecidos e completa os que faltam. */
export function sanitizePresets(p: Record<string, Partial<Config>> | null | undefined): Record<string, Config> {
  const out: Record<string, Config> = {};
  for (const id in PRESET_MAP) out[id] = sanitizeConfig(p?.[id], PRESET_MAP[id]);
  return out;
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m < 10 ? '0' : ''}${m}:${sec < 10 ? '0' : ''}${sec}`;
}
