import type { Config } from './timer';

export interface Preset {
  id: string;
  name: string;
  config: Config;
}

// Preparação e descanso não vieram na especificação: valores sugeridos, ajustáveis.
export const PRESETS: Preset[] = [
  { id: 'kids', name: 'Kids', config: { prepS: 10, roundS: 3 * 60, restS: 60, rounds: 6 } },
  { id: 'adulto', name: 'Adulto', config: { prepS: 10, roundS: 5 * 60, restS: 60, rounds: 10 } },
  { id: 'nogi', name: 'NoGi', config: { prepS: 10, roundS: 5 * 60, restS: 60, rounds: 8 } },
  { id: 'drill', name: 'Drill', config: { prepS: 10, roundS: 2 * 60, restS: 30, rounds: 10 } },
];

export const PRESET_MAP: Record<string, Config> = Object.fromEntries(PRESETS.map((p) => [p.id, p.config]));

export const DEFAULT_PRESET = PRESETS[1];
