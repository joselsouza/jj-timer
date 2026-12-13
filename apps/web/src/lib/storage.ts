import { DEFAULT_PRESET, PAIR_TOKEN_RE, PAIR_TTL_MS, ROOM_ALPHABET, sanitizeConfig, sanitizePresets, type Config } from '@jjt/core';

const K_CONFIG = 'jjt:config';
const K_ROOM = 'jjt:room';
const K_PAIR = 'jjt:pair';

function read<T>(k: string): T | null {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function write(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* modo privado / sem espaço */
  }
}

export interface Saved {
  config: Config;
  presetId: string | null;
  /** Presets com os ajustes feitos pela academia */
  presets: Record<string, Config>;
}

/** Última configuração usada: "fica salvo para a próxima aula". */
export function loadSaved(): Saved {
  const s = read<Saved>(K_CONFIG);
  const presets = sanitizePresets(s?.presets);
  const presetId = s ? (s.presetId && presets[s.presetId] ? s.presetId : null) : DEFAULT_PRESET.id;
  return {
    // Com preset selecionado, o preset salvo manda (mantém os dois sempre iguais).
    config: presetId ? presets[presetId] : sanitizeConfig(s?.config, DEFAULT_PRESET.config),
    presetId,
    presets,
  };
}
export const saveSaved = (s: Saved): void => write(K_CONFIG, s);

function random(len: number, alphabet: string): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export interface RoomId {
  code: string;
  key: string; // segredo da TV: só ela pode reabrir a sala como TV
}

/** Código fixo por aparelho: o celular pode salvar o link e reusar em toda aula. */
export function loadRoom(): RoomId {
  const r = read<RoomId>(K_ROOM);
  if (r && /^[A-Z2-9]{6}$/.test(r.code) && r.key?.length >= 16) return r;
  const fresh = { code: random(6, ROOM_ALPHABET), key: random(32, 'abcdefghijklmnopqrstuvwxyz0123456789') };
  write(K_ROOM, fresh);
  return fresh;
}

export function newRoom(): RoomId {
  localStorage.removeItem(K_ROOM);
  return loadRoom();
}

export interface Pair {
  token: string;
  exp: number;
}

/** Token do QR code da TV: vale 24 h (PAIR_TTL_MS). Vencido ou ausente, gera outro. */
export function loadPair(): Pair {
  const p = read<Pair>(K_PAIR);
  if (p && PAIR_TOKEN_RE.test(p.token) && p.exp > Date.now()) return p;
  return newPair();
}

export function newPair(): Pair {
  const fresh = { token: random(20, 'abcdefghijklmnopqrstuvwxyz0123456789'), exp: Date.now() + PAIR_TTL_MS };
  write(K_PAIR, fresh);
  return fresh;
}

export const uid = (): string => random(12, 'abcdefghijklmnopqrstuvwxyz0123456789');
