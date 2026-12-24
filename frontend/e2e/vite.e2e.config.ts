import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.ts';

// The app's own Vite config in mock mode, moved to the browser tests' ports so `npm run local` and `dev` can stay open.
export default defineConfig((env) =>
  mergeConfig(typeof base === 'function' ? base(env) : base, {
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { port: 5174, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3101' } },
  }),
);
