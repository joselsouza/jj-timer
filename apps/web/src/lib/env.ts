// URLs resolvidas por ambiente. Em dev, sem .env, tudo deriva do host da página,
// então abrir a TV por http://<ip-do-mac>:5173 já gera um QR que o celular alcança.

const isNativeShell = (): boolean =>
  !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

export function relayUrl(): string {
  const env = import.meta.env.VITE_RELAY_URL as string | undefined;
  if (env) return env.replace(/\/$/, '');
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.hostname}:8787`;
}

export function publicUrl(): string {
  const env = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  if (env) return env.replace(/\/$/, '') + '/';
  return location.origin + location.pathname;
}

export function controllerLink(code: string, token: string): string {
  return `${publicUrl()}#/c/${code}/${token}`;
}

/** Celular: tela de toque pequena. TVs, computadores e tablets abrem direto a tela da TV. */
export const isPhone = (): boolean =>
  !!window.matchMedia?.('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;

/** No app Android (Capacitor) a tela inicial é sempre a TV. */
export const startsAsTv = isNativeShell;

/** QR com "localhost" não funciona no celular: avisamos na tela. */
export const linkIsLocalOnly = (): boolean => /\/\/(localhost|127\.0\.0\.1)[:/]/.test(controllerLink('X', 'x'));
