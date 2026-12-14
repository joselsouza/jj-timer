// Ícones em SVG (traço/preenchimento com currentColor). Nada de emoji nem
// caracteres de símbolo: algumas TVs e celulares trocam esses glifos por emoji.

const PATHS = {
  prev: '<path d="M6 5h2v14H6z"/><path d="M19 5v14L9 12z"/>',
  next: '<path d="M16 5h2v14h-2z"/><path d="M5 5v14l10-7z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  reset:
    '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M5.5 12a6.5 6.5 0 1 0 2-4.7"/><path d="M4 4.5v5.5h5.5z"/>',
  settings:
    '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.6"/><circle cx="15" cy="17" r="2.6"/>',
  fullscreen:
    '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  phone:
    '<rect x="6.5" y="2.5" width="11" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10.5 18h3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  close:
    '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function iconSvg(name: IconName): string {
  return `<svg class="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
}

export function icon(name: IconName): HTMLElement {
  const span = document.createElement('span');
  span.className = 'icon-wrap';
  span.innerHTML = iconSvg(name);
  return span;
}
