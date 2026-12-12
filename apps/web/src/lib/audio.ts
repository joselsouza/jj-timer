// Apitos gerados por oscilador (Web Audio): latência zero, sem arquivos, funciona offline.
// Navegadores só liberam áudio após um gesto do usuário: chame unlock() num keydown/click.

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function getCtx(): Ctx | null {
  if (ctx) return ctx;
  const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx = new C();
  return ctx;
}

export function audioReady(): boolean {
  const c = getCtx();
  return !!c && c.state === 'running';
}

export async function unlock(): Promise<boolean> {
  const c = getCtx();
  if (!c) return false;
  if (c.state !== 'running') {
    try {
      await c.resume();
    } catch {
      return false;
    }
  }
  // Toca um silêncio: necessário em alguns WebKit para "abrir" a saída.
  const o = c.createOscillator();
  const g = c.createGain();
  g.gain.value = 0;
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.01);
  return c.state === 'running';
}

function tone(freq: number, start: number, dur: number, vol = 0.9): void {
  const c = getCtx();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  // Envelope curto evita "click" no começo/fim do bipe.
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol * 0.35, start + 0.01);
  g.gain.setValueAtTime(vol * 0.35, start + dur - 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function pattern(freq: number, count: number, dur: number, gap: number): void {
  const c = getCtx();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime + 0.02;
  for (let i = 0; i < count; i++) tone(freq, t + i * (dur + gap), dur);
}

export const sounds = {
  /** Últimos 3 segundos de cada fase */
  countdown: () => pattern(880, 1, 0.12, 0),
  /** Começo do round: bipe longo duplo */
  roundStart: () => pattern(1320, 2, 0.45, 0.12),
  /** Fim do round (vai para descanso): triplo */
  roundEnd: () => pattern(660, 3, 0.3, 0.12),
  /** Começo da preparação */
  prepStart: () => pattern(990, 1, 0.25, 0),
  /** Treino acabou */
  done: () => pattern(660, 3, 0.7, 0.2),
};
