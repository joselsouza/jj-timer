import { describe, expect, it } from 'vitest';
import {
  apply,
  currentStep,
  formatClock,
  formatDuration,
  sanitizePresets,
  initialState,
  PRESET_MAP,
  remaining,
  sanitizeConfig,
  sequence,
  snapshot,
  tick,
  type Config,
} from '../src';

const cfg: Config = { prepS: 10, roundS: 60, restS: 20, rounds: 3 };
const T0 = 1_000_000;

describe('sequence', () => {
  it('prep, rounds e descansos sem descanso no final', () => {
    expect(sequence(cfg).map((s) => `${s.phase}${s.round}`)).toEqual([
      'prep1', 'round1', 'rest2', 'round2', 'rest3', 'round3',
    ]);
  });
  it('omite prep e rest quando zerados', () => {
    expect(sequence({ ...cfg, prepS: 0, restS: 0 }).map((s) => s.phase)).toEqual(['round', 'round', 'round']);
  });
});

describe('fluxo completo', () => {
  it('start → prep → round → rest → … → done', () => {
    let { state, events } = apply(initialState(cfg), { t: 'start' }, T0);
    expect(state.status).toBe('running');
    expect(currentStep(state)?.phase).toBe('prep');
    expect(events[0]).toMatchObject({ type: 'phase', to: { phase: 'prep' } });

    ({ state, events } = tick(state, T0 + 9_999));
    expect(events).toEqual([]);
    expect(remaining(state, T0 + 9_999)).toBe(1);

    ({ state, events } = tick(state, T0 + 10_000));
    expect(currentStep(state)).toMatchObject({ phase: 'round', round: 1 });
    expect(state.endsAt).toBe(T0 + 70_000);

    // total = 10 + 60 + 20 + 60 + 20 + 60 = 230 s
    ({ state, events } = tick(state, T0 + 230_000));
    expect(state.status).toBe('done');
    expect(events[events.length - 1]).toEqual({ type: 'done' });
    expect(snapshot(state, T0 + 230_000)).toMatchObject({ status: 'done', round: 3, remainingMs: 0 });
  });

  it('mantém o compasso mesmo com tick atrasado (sem drift)', () => {
    let { state } = apply(initialState(cfg), { t: 'start' }, T0);
    ({ state } = tick(state, T0 + 10_500)); // 500 ms atrasado
    expect(state.endsAt).toBe(T0 + 70_000);
  });
});

describe('pausa', () => {
  it('congela o tempo e retoma de onde parou', () => {
    let { state } = apply(initialState(cfg), { t: 'start' }, T0);
    ({ state } = apply(state, { t: 'toggle' }, T0 + 4_000));
    expect(state.status).toBe('paused');
    expect(remaining(state, T0 + 999_999)).toBe(6_000);
    ({ state } = apply(state, { t: 'toggle' }, T0 + 50_000));
    expect(state.status).toBe('running');
    expect(state.endsAt).toBe(T0 + 56_000);
  });
});

describe('next / prev / reset', () => {
  it('next pula de fase mantendo rodando', () => {
    let { state } = apply(initialState(cfg), { t: 'start' }, T0);
    ({ state } = apply(state, { t: 'next' }, T0 + 1_000));
    expect(currentStep(state)?.phase).toBe('round');
    expect(state.endsAt).toBe(T0 + 61_000);
  });
  it('prev reinicia a fase se passou de 3 s, senão volta', () => {
    let { state } = apply(initialState(cfg), { t: 'start' }, T0);
    ({ state } = apply(state, { t: 'next' }, T0)); // round 1
    ({ state } = apply(state, { t: 'prev' }, T0 + 10_000));
    expect(currentStep(state)?.phase).toBe('round');
    expect(remaining(state, T0 + 10_000)).toBe(60_000);
    ({ state } = apply(state, { t: 'prev' }, T0 + 11_000));
    expect(currentStep(state)?.phase).toBe('prep');
  });
  it('reset volta para idle e incrementa seq', () => {
    let { state } = apply(initialState(cfg), { t: 'start' }, T0);
    const seq = state.seq;
    ({ state } = apply(state, { t: 'reset' }, T0 + 1));
    expect(state.status).toBe('idle');
    expect(state.seq).toBe(seq + 1);
  });
});

describe('config e presets', () => {
  it('preset troca config e volta para idle', () => {
    const { state } = apply(initialState(cfg), { t: 'preset', id: 'kids' }, T0);
    expect(state.config).toEqual(PRESET_MAP.kids);
    expect(state.presetId).toBe('kids');
    expect(formatClock(state.remainingMs)).toBe('03:00');
  });
  it('ajuste fino com preset selecionado edita o próprio preset', () => {
    let { state } = apply(initialState(cfg), { t: 'preset', id: 'kids' }, T0);
    const edited = { ...PRESET_MAP.kids, roundS: 210, rounds: 7 };
    ({ state } = apply(state, { t: 'setConfig', config: edited }, T0));
    expect(state.presetId).toBe('kids');
    expect(state.presets.kids).toEqual(edited);
    expect(state.config).toEqual(edited);
    // trocar de preset e voltar mantém a edição
    ({ state } = apply(state, { t: 'preset', id: 'drill' }, T0));
    ({ state } = apply(state, { t: 'preset', id: 'kids' }, T0));
    expect(state.config).toEqual(edited);
    expect(snapshot(state, T0).presets.kids).toEqual(edited);
    // os outros presets não mudam
    expect(state.presets.adulto).toEqual(PRESET_MAP.adulto);
  });
  it('ajuste fino sem preset vira configuração personalizada', () => {
    let { state } = apply(initialState(cfg), { t: 'setConfig', config: { ...cfg, rounds: 4 } }, T0);
    expect(state.presetId).toBeNull();
    expect(state.presets).toEqual(PRESET_MAP);
  });
  it('restaurar presets volta aos valores originais', () => {
    let { state } = apply(initialState(cfg), { t: 'preset', id: 'kids' }, T0);
    ({ state } = apply(state, { t: 'setConfig', config: { ...PRESET_MAP.kids, rounds: 9 } }, T0));
    ({ state } = apply(state, { t: 'restorePresets' }, T0));
    expect(state.presets).toEqual(PRESET_MAP);
    expect(state.config).toEqual(PRESET_MAP.kids);
  });
  it('formatDuration e sanitizePresets', () => {
    expect([formatDuration(180), formatDuration(210), formatDuration(45)]).toEqual(['3min', '3:30', '45s']);
    expect(sanitizePresets({ kids: { rounds: 500 } as Partial<Config>, intruso: cfg } as never)).toEqual({
      ...PRESET_MAP,
      kids: { ...PRESET_MAP.kids, rounds: 99 },
    });
  });
  it('sanitiza valores fora do limite', () => {
    expect(sanitizeConfig({ prepS: -5, roundS: 99999, restS: Number.NaN, rounds: 0 }, cfg)).toEqual({
      prepS: 0, roundS: 3600, restS: 20, rounds: 1,
    });
  });
  it('formatClock arredonda para cima', () => {
    expect(formatClock(299_001)).toBe('05:00');
    expect(formatClock(1)).toBe('00:01');
    expect(formatClock(0)).toBe('00:00');
  });
});
