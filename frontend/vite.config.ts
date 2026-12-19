// ADR-5 layer 3: `@platform` resolves to platform/mock in `local` and to platform/azure in
// `production`, so mock files are never in the production module graph. `vite build` in any
// mode but `production` (and the hosted test build, below) throws.
// Hosted test build (ARCH-hosted-test 3): `--mode hosted` resolves `@platform` to platform/mock/hosted and
// may write only to a folder named `dist-hosted`; `production` may never write there. So mock code can
// never land in `frontend/dist`, the folder that is deployed.
import react from '@vitejs/plugin-react';
import { basename, resolve } from 'node:path';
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

const HOSTED_OUT = 'dist-hosted';

/** Hosted pages are for test sites only: keep search engines out (the server also sends a header). */
function hostedRobotsMeta(): Plugin {
  return {
    name: 'intake-hosted-noindex',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head-prepend' },
    ],
  };
}

/** The output folder rule: mode hosted -> dist-hosted only; mode production -> never dist-hosted. */
function outputFolderRule(mode: string): Plugin {
  return {
    name: 'intake-output-folder-rule',
    configResolved(resolved) {
      if (resolved.command !== 'build') return;
      const name = basename(resolve(resolved.root, resolved.build.outDir));
      if (mode === 'hosted' && name !== HOSTED_OUT) {
        throw new Error(`vite build --mode hosted must write to a folder named "${HOSTED_OUT}" (got "${name}"). Hosted output is mock output.`);
      }
      if (mode !== 'hosted' && name === HOSTED_OUT) {
        throw new Error(`vite build --mode ${mode} must not write to a folder named "${HOSTED_OUT}"; that folder is for the hosted test build only.`);
      }
    },
  };
}

/**
 * NOTE: Vite 8 refuses `--mode local` for ANY command ("conflicts with the .local postfix for
 * .env files"), so `vite --mode local` (the current `dev` script) cannot start. Every mode but
 * `production` gets the mock platform, so run `vite --mode mock` (or plain `vite`) instead.
 */
export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode !== 'production' && mode !== 'hosted') {
    throw new Error(
      `vite build must run with --mode production (got "${mode}"). A local build would ship the mock platform.`,
    );
  }
  const platform = mode === 'production' ? 'azure' : mode === 'hosted' ? 'mock/hosted' : 'mock';
  return {
    plugins: [
      react(),
      outputFolderRule(mode),
      ...(mode === 'production' ? [] : [localContentSecurityPolicy()]),
      ...(mode === 'hosted' ? [hostedRobotsMeta()] : []),
    ],
    build: { outDir: mode === 'hosted' ? HOSTED_OUT : 'dist' },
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
