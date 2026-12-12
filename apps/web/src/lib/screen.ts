// Mantém a tela acesa e controla tela cheia, com fallbacks por plataforma.

type WakeLockSentinelLike = { release: () => Promise<void> };
let lock: WakeLockSentinelLike | null = null;

export async function keepAwake(): Promise<void> {
  // Samsung Tizen
  const tizen = (window as unknown as { tizen?: { power?: { request: (a: string, b: string) => void } } }).tizen;
  try {
    tizen?.power?.request('SCREEN', 'SCREEN_NORMAL');
  } catch {
    /* ignore */
  }
  // Navegadores modernos (no app Android o FLAG_KEEP_SCREEN_ON cuida disso)
  const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
  if (!wl) return;
  try {
    lock = await wl.request('screen');
  } catch {
    lock = null;
  }
}

export function installWakeLock(): void {
  void keepAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void keepAwake();
  });
  // Alguns navegadores só concedem após um gesto.
  window.addEventListener('pointerdown', () => !lock && void keepAwake(), { passive: true });
  window.addEventListener('keydown', () => !lock && void keepAwake());
}

export function toggleFullscreen(): void {
  const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (d.fullscreenElement || d.webkitFullscreenElement) {
    (d.exitFullscreen?.bind(d) ?? d.webkitExitFullscreen?.bind(d))?.();
  } else {
    (el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el))?.();
  }
}

export const fullscreenSupported = (): boolean =>
  !!(document.documentElement.requestFullscreen || (document.documentElement as unknown as { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen);
