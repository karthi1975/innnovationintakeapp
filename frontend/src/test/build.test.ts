// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import createConfig from '../../vite.config.ts';

const FRONTEND = fileURLToPath(new URL('../../', import.meta.url));
const SENTINEL = '__LOCAL_ONLY_DO_NOT_DEPLOY__';
const vite = (args: string[]) => spawnSync('npx', ['vite', ...args], { cwd: FRONTEND, encoding: 'utf8' });
type ConfigFn = (env: { command: 'serve' | 'build'; mode: string }) => { resolve: { alias: Record<string, string> } };
const config = createConfig as unknown as ConfigFn;

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? filesIn(p) : [p];
  });
}

describe('vite modes (ADR-5 layer 3)', () => {
  it('config function throws for a build in local mode', () => {
    expect(() => config({ command: 'build', mode: 'local' })).toThrow(/--mode production/);
  });

  it('aliases @platform to mock in local and to azure in production', () => {
    for (const mode of ['local', 'mock', 'development']) {
      expect(config({ command: 'serve', mode }).resolve.alias['@platform']).toMatch(/platform\/mock\/index\.ts$/);
    }
    expect(config({ command: 'build', mode: 'production' }).resolve.alias['@platform']).toMatch(/platform\/azure\/index\.ts$/);
  });

  it('`vite build --mode local` exits non-zero', { timeout: 60_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'intake-local-'));
    const r = vite(['build', '--mode', 'local', '--outDir', out]);
    rmSync(out, { recursive: true, force: true });
    expect(r.status).not.toBe(0);
    expect(`${r.stdout}${r.stderr}`).toMatch(/--mode production/);
  });

  it('`vite build --mode production` succeeds and its output has no sentinel and no mock', { timeout: 180_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'intake-prod-'));
    try {
      const r = vite(['build', '--mode', 'production', '--outDir', out, '--emptyOutDir']);
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      const files = filesIn(out);
      expect(files.some((f) => f.endsWith('index.html'))).toBe(true);
      for (const f of files) {
        const text = readFileSync(f, 'utf8');
        expect(text.includes(SENTINEL), f).toBe(false);
        expect(text.includes('MOCK MODE'), f).toBe(false);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it('aliases @platform to the hosted platform only in mode hosted, and allows a hosted build', () => {
    expect(config({ command: 'build', mode: 'hosted' }).resolve.alias['@platform']).toMatch(/platform\/mock\/hosted\/index\.ts$/);
    expect(config({ command: 'serve', mode: 'hosted' }).resolve.alias['@platform']).toMatch(/platform\/mock\/hosted\/index\.ts$/);
    // Every other non-production build is still refused with today's message.
    expect(() => config({ command: 'build', mode: 'mock' })).toThrow(/--mode production/);
  });

  it('`vite build --mode hosted` into a folder named dist-hosted shows TEST SITE, noindex, no inline script, and no production code path', { timeout: 180_000 }, () => {
    const parent = mkdtempSync(join(tmpdir(), 'intake-hosted-'));
    const out = join(parent, 'dist-hosted');
    try {
      const r = vite(['build', '--mode', 'hosted', '--outDir', out, '--emptyOutDir']);
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      const files = filesIn(out);
      const html = readFileSync(join(out, 'index.html'), 'utf8');
      expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"\s*\/?>/);
      expect(html).toMatch(/Content-Security-Policy/);
      expect(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'inline script in index.html').toBe(false);
      const all = files.map((f) => readFileSync(f, 'utf8')).join('\n');
      expect(all).toContain('TEST SITE');
      expect(all).toContain('Sign out of the test site');
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('`--mode hosted` into a folder not named dist-hosted fails', { timeout: 60_000 }, () => {
    const parent = mkdtempSync(join(tmpdir(), 'intake-hosted-bad-'));
    try {
      const r = vite(['build', '--mode', 'hosted', '--outDir', join(parent, 'dist')]);
      expect(r.status).not.toBe(0);
      expect(`${r.stdout}${r.stderr}`).toMatch(/dist-hosted/);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('`--mode production` into a folder named dist-hosted fails', { timeout: 60_000 }, () => {
    const parent = mkdtempSync(join(tmpdir(), 'intake-prod-bad-'));
    try {
      const r = vite(['build', '--mode', 'production', '--outDir', join(parent, 'dist-hosted')]);
      expect(r.status).not.toBe(0);
      expect(`${r.stdout}${r.stderr}`).toMatch(/dist-hosted/);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('keeps hosted output out of git and out of lint, and the sentinel scan folders unchanged', () => {
    const root = join(FRONTEND, '..');
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toMatch(/^dist-hosted\/$/m);
    expect(readFileSync(join(root, 'eslint.config.js'), 'utf8')).toContain("'**/dist-hosted/**'");
    expect(readFileSync(join(root, 'tools/sentinel-scan.mjs'), 'utf8')).toContain(
      "const DEFAULT_DIRS = ['frontend/dist', 'backend/dist', 'backend/.build', 'infra/cdk.out'];",
    );
    const scripts = (JSON.parse(readFileSync(join(FRONTEND, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['build:hosted']).toBe('vite build --mode hosted');
  });
});
