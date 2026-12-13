import { publicUrl } from './env';

// Spotify (EXPERIMENTAL): login OAuth com PKCE feito no celular e controle da
// reprodução pela Web API. Nada passa pelo relay nem pela TV: o token fica só
// no celular. A música toca no app Spotify da TV (ou em qualquer aparelho com
// Spotify Connect); aqui só mandamos os comandos.
//
// Requisitos do Spotify (2026): conta Premium, app criado em
// developer.spotify.com com o Redirect URI = URL pública do site, e cada conta
// que for usar cadastrada em "User Management" do app (máximo 5 em Development Mode).

const CLIENT_ID = ((import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) ?? '').trim();
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private';
const K_TOKEN = 'jjt:spotify';
const K_PENDING = 'jjt:spotify:pending';
const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

interface Token {
  access: string;
  refresh: string;
  expiresAt: number;
}
interface Pending {
  verifier: string;
  state: string;
  hash: string;
}

export const spotifyEnabled = (): boolean => CLIENT_ID.length > 0;
const redirectUri = (): string => publicUrl();

function readJson<T>(k: string): T | null {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sem espaço / modo privado */
  }
}

export const isLoggedIn = (): boolean => !!readJson<Token>(K_TOKEN)?.refresh;
export const logout = (): void => localStorage.removeItem(K_TOKEN);

function randomString(len: number): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += abc[bytes[i] % abc.length];
  return out;
}

async function challengeOf(verifier: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  let bin = '';
  for (let i = 0; i < digest.length; i++) bin += String.fromCharCode(digest[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** iPhone/iPad (inclui iPad com "site para computador", que se apresenta como Mac). */
export const isIOS = (): boolean =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Abre o login do Spotify. Ao voltar, finishLogin() devolve o usuário para `location.hash`.
 * `viaApp` (só iPhone): pede a autorização ao app Spotify instalado pelo esquema
 * spotify-action://, o mesmo que o SDK oficial de iOS usa; o app devolve para o
 * Redirect URI (este site) com ?code=…. No Android isso não existe para sites: o
 * app só devolve o resultado para outro app nativo.
 */
export async function startLogin(viaApp = false): Promise<void> {
  if (!window.crypto?.subtle) throw new SpotifyError(0, 'Este navegador precisa de HTTPS para entrar no Spotify.');
  const pending: Pending = { verifier: randomString(64), state: randomString(16), hash: location.hash };
  writeJson(K_PENDING, pending);
  const q = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: SCOPES,
    state: pending.state,
    code_challenge_method: 'S256',
    code_challenge: await challengeOf(pending.verifier),
  });
  location.assign(`${viaApp ? 'spotify-action://' : 'https://accounts.spotify.com/'}authorize?${q}`);
}

/** Voltando do Spotify com ?code=…&state=… (ou ?error=…). */
export const isCallback = (): boolean => {
  const q = new URLSearchParams(location.search);
  return !!readJson<Pending>(K_PENDING) && q.has('state') && (q.has('code') || q.has('error'));
};

/** Troca o código pelo token e limpa a URL, devolvendo o hash de antes do login. */
export async function finishLogin(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const pending = readJson<Pending>(K_PENDING);
  localStorage.removeItem(K_PENDING);
  history.replaceState(null, '', location.pathname + (pending?.hash || ''));
  const code = q.get('code');
  if (!pending || !code || q.get('state') !== pending.state) return;
  try {
    await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      client_id: CLIENT_ID,
      code_verifier: pending.verifier,
    });
  } catch {
    /* a tela de música mostra "Conectar" de novo */
  }
}

async function tokenRequest(body: Record<string, string>): Promise<Token> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) throw new SpotifyError(res.status, 'Falha ao entrar no Spotify.');
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  const prev = readJson<Token>(K_TOKEN);
  const tok: Token = {
    access: j.access_token,
    refresh: j.refresh_token ?? prev?.refresh ?? '',
    expiresAt: Date.now() + (j.expires_in - 60) * 1000,
  };
  writeJson(K_TOKEN, tok);
  return tok;
}

let refreshing: Promise<Token> | null = null;
async function accessToken(force = false): Promise<string> {
  const tok = readJson<Token>(K_TOKEN);
  if (!tok?.refresh) throw new SpotifyError(401, 'Conecte o Spotify.');
  if (!force && Date.now() < tok.expiresAt) return tok.access;
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh, client_id: CLIENT_ID }).finally(() => {
    refreshing = null;
  });
  try {
    return (await refreshing).access;
  } catch (e) {
    if (e instanceof SpotifyError && (e.status === 400 || e.status === 401)) logout();
    throw new SpotifyError(401, 'A sessão do Spotify expirou. Conecte de novo.');
  }
}

export class SpotifyError extends Error {
  constructor(
    public status: number,
    message: string,
    public reason = '',
  ) {
    super(message);
  }
}

function friendly(status: number, reason: string, apiMsg: string): string {
  if (status === 401) return 'A sessão do Spotify expirou. Conecte de novo.';
  if (status === 403 && reason === 'PREMIUM_REQUIRED') return 'O controle remoto do Spotify exige conta Premium.';
  if (status === 403)
    return 'O Spotify recusou o acesso. A conta precisa ser Premium e estar na lista de usuários do app (developer.spotify.com).';
  if (status === 404) return 'Nenhum aparelho ativo. Abra o Spotify na TV e toque nela em "Tocar em".';
  if (status === 429) return 'Muitos comandos seguidos. Espere alguns segundos.';
  return apiMsg || `Erro do Spotify (${status}).`;
}

async function call<T = unknown>(method: string, path: string, body?: unknown, retried = false): Promise<T | null> {
  const token = await accessToken(retried);
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !retried) return call<T>(method, path, body, true);
  if (res.status === 204 || res.status === 202) return null;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* alguns endpoints de comando devolvem texto vazio/solto */
  }
  if (!res.ok) {
    const err = (json as { error?: { message?: string; reason?: string } } | null)?.error;
    throw new SpotifyError(res.status, friendly(res.status, err?.reason ?? '', err?.message ?? ''), err?.reason ?? '');
  }
  return json as T;
}

// ---------- endpoints usados ----------

export interface Device {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  supports_volume: boolean;
  volume_percent: number | null;
}
export interface PlayerState {
  is_playing: boolean;
  device: Device;
  item: { name: string; artists?: { name: string }[]; album?: { images?: { url: string; width: number }[] }; show?: { name: string } } | null;
}
export interface Playlist {
  name: string;
  uri: string;
}

export const getPlayer = (): Promise<PlayerState | null> => call<PlayerState>('GET', '/me/player');
export const getDevices = async (): Promise<Device[]> => (await call<{ devices: Device[] }>('GET', '/me/player/devices'))?.devices ?? [];
export const transfer = (deviceId: string): Promise<unknown> => call('PUT', '/me/player', { device_ids: [deviceId], play: true });
export const play = (deviceId?: string, contextUri?: string): Promise<unknown> =>
  call('PUT', `/me/player/play${deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : ''}`, contextUri ? { context_uri: contextUri } : undefined);
export const pause = (): Promise<unknown> => call('PUT', '/me/player/pause');
export const next = (): Promise<unknown> => call('POST', '/me/player/next');
export const previous = (): Promise<unknown> => call('POST', '/me/player/previous');
export const setVolume = (pct: number): Promise<unknown> =>
  call('PUT', `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, Math.round(pct)))}`);
export const getPlaylists = async (): Promise<Playlist[]> =>
  ((await call<{ items: (Playlist | null)[] }>('GET', '/me/playlists?limit=50'))?.items ?? []).filter((p): p is Playlist => !!p?.uri);
