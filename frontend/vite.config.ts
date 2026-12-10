// ADR-5 layer 3: `@platform` resolves to platform/mock in `local` and to platform/azure in
// `production`, so mock files are never in the production module graph. `vite build` in any
// mode but `production` throws.
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const src = fileURLToPath(new URL('./src', import.meta.url));

/** Local runs may talk only to their own origin (ARCH "Network boundary"). */
function localContentSecurityPolicy(): Plugin {
  return {
    name: 'intake-local-csp',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: "connect-src 'self'" },
        injectTo: 'head-prepend',
      },
    ],
  };
}

/**
 * NOTE: Vite 8 refuses `--mode local` for ANY command ("conflicts with the .local postfix for
 * .env files"), so `vite --mode local` (the current `dev` script) cannot start. Every mode but
 * `production` gets the mock platform, so run `vite --mode mock` (or plain `vite`) instead.
 */
export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode !== 'production') {
    throw new Error(
      `vite build must run with --mode production (got "${mode}"). A local build would ship the mock platform.`,
    );
  }
  const platform = mode === 'production' ? 'azure' : 'mock';
  return {
    plugins: [react(), ...(mode === 'production' ? [] : [localContentSecurityPolicy()])],
    resolve: {
      alias: {
        '@platform': `${src}/platform/${platform}/index.ts`,
        '@': src,
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:3001' },
    },
    preview: { host: '127.0.0.1', port: 4173 },
  };
});
