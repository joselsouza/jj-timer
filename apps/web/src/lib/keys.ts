// Mapa único de teclas → ações. Cada TV manda códigos diferentes para o mesmo botão;
// o resto do app só conhece as ações.

export type Action = 'toggle' | 'next' | 'prev' | 'reset' | 'presetUp' | 'presetDown' | 'fullscreen' | 'back' | 'ok';

const BY_KEY: Record<string, Action> = {
  ' ': 'toggle',
  Spacebar: 'toggle',
  MediaPlayPause: 'toggle',
  MediaPlay: 'toggle',
  MediaPause: 'toggle',
  Enter: 'ok',
  ArrowRight: 'next',
  Right: 'next',
  MediaTrackNext: 'next',
  MediaFastForward: 'next',
  ArrowLeft: 'prev',
  Left: 'prev',
  MediaTrackPrevious: 'prev',
  MediaRewind: 'prev',
  ArrowUp: 'presetUp',
  Up: 'presetUp',
  ArrowDown: 'presetDown',
  Down: 'presetDown',
  r: 'reset',
  R: 'reset',
  MediaStop: 'reset',
  f: 'fullscreen',
  F: 'fullscreen',
  Escape: 'back',
  GoBack: 'back',
  BrowserBack: 'back',
};

// TVs antigas às vezes só preenchem keyCode.
const BY_CODE: Record<number, Action> = {
  32: 'toggle',
  13: 'ok', // OK do D-pad (Android TV, Tizen, webOS)
  23: 'ok', // DPAD_CENTER em alguns WebViews
  179: 'toggle', // MediaPlayPause
  10252: 'toggle', // Samsung Tizen Play/Pause
  415: 'toggle', // Play (Tizen/webOS)
  19: 'toggle', // Pause (Tizen/webOS)
  39: 'next',
  417: 'next', // FastForward
  176: 'next',
  37: 'prev',
  412: 'prev', // Rewind
  177: 'prev',
  38: 'presetUp',
  40: 'presetDown',
  413: 'reset', // Stop
  10009: 'back', // Samsung Voltar
  461: 'back', // LG Voltar
  8: 'back',
};

export function actionFor(e: KeyboardEvent): Action | null {
  return BY_KEY[e.key] ?? BY_CODE[e.keyCode] ?? null;
}

/** Samsung Tizen exige registrar as teclas de mídia para recebê-las. */
export function registerTvKeys(): void {
  const tizen = (window as unknown as { tizen?: { tvinputdevice?: { registerKeyBatch?: (k: string[]) => void } } }).tizen;
  try {
    tizen?.tvinputdevice?.registerKeyBatch?.(['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind']);
  } catch {
    /* fora da Samsung */
  }
}
