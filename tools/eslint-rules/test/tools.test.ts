import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM JavaScript tools
import { findSentinel, SENTINEL } from '../../sentinel-scan.mjs';
// @ts-expect-error plain ESM JavaScript tools
import { checkSopsEnv } from '../../check-sops-encrypted.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const runner = join(root, 'tools/run-or-stub.mjs');
const node = (...args: string[]) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });

describe('sentinel scan', () => {
  it('flags a bundle containing the sentinel and passes a clean one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sentinel-'));
    mkdirSync(join(dir, 'clean'));
    mkdirSync(join(dir, 'dirty'));
    writeFileSync(join(dir, 'clean/a.js'), 'console.log("hi")');
    writeFileSync(join(dir, 'dirty/b.js'), `var x="${SENTINEL}";`);
    expect(findSentinel(join(dir, 'clean'))).toEqual([]);
    expect(findSentinel(join(dir, 'dirty'))).toEqual([join(dir, 'dirty/b.js')]);
    expect(node('tools/sentinel-scan.mjs', join(dir, 'dirty')).status).toBe(1);
    expect(node('tools/sentinel-scan.mjs', join(dir, 'clean')).status).toBe(0);
  });
});

describe('SOPS encrypted check (structural, never decrypts)', () => {
  const good = ['FOO=ENC[AES256_GCM,data:abc,iv:x,tag:y,type:str]', 'sops_age__list_0__map_enc=-----BEGIN', 'sops_mac=ENC[AES256_GCM,data:z]'].join('\n');
  it('accepts a file where every value is ENC[...] and metadata is present', () => {
    expect(checkSopsEnv(good)).toEqual([]);
  });
  it('rejects a plaintext value, and never echoes it', () => {
    const problems = checkSopsEnv(good + '\nOPEN_AI_API_KEY=sk-plaintext-secret');
    expect(problems).toHaveLength(1);
    expect(problems.join()).not.toContain('sk-plaintext-secret');
  });
  it('rejects a file with no sops metadata', () => {
    expect(checkSopsEnv('FOO=bar').length).toBeGreaterThan(0);
  });
});

describe('run-or-stub', () => {
  it('fails a required script whose task has not landed, naming the task', () => {
    const r = node(runner, 'required', 'T08', 'scripts/does-not-exist.sh');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Not implemented until T08');
  });
  it('skips an optional script visibly', () => {
    const r = node(runner, 'optional', 'T03', 'scripts/does-not-exist.ts');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('[skipped]');
  });
  it('runs the file when it exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ros-'));
    writeFileSync(join(dir, 'ok.mjs'), 'process.exit(7)');
    expect(node(runner, 'required', 'T00', join(dir, 'ok.mjs')).status).toBe(7);
  });
});
