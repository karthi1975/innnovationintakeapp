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
});
