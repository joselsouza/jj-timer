import legacy from '@vitejs/plugin-legacy';
import { defineConfig } from 'vite';

// TVs Samsung/LG de 2017–2020 rodam Chromium 56–79: o plugin legacy gera
// um bundle extra com polyfills que essas TVs carregam automaticamente.
export default defineConfig({
  base: './',
  build: { target: 'es2017' },
  plugins: [legacy({ targets: ['chrome >= 53', 'safari >= 12', 'android >= 6'], modernPolyfills: true })],
});
