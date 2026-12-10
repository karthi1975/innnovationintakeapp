import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvFileProvider, parseEnvFile } from '../../src/adapters/secrets/envFile.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const fileWith = (text: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'envfile-'));
  dirs.push(dir);
  const path = join(dir, '.env');
  writeFileSync(path, text, { mode: 0o600 });
  return path;
};

describe('parseEnvFile', () => {
  it('reads NAME=value lines, skipping comments and blanks, and strips matching quotes', () => {
    const m = parseEnvFile('# c\n\nA=1\nexport B="two words"\nC=\'x\'\nBAD LINE\nD=a=b\n');
    expect(Object.fromEntries(m)).toEqual({ A: '1', B: 'two words', C: 'x', D: 'a=b' });
  });
});

describe('EnvFileProvider', () => {
  it('returns values from the file and null for a name that is not there', async () => {
    const p = new EnvFileProvider(fileWith('OPEN_AI_API_KEY=fake-value\n'));
    expect(await p.get('OPEN_AI_API_KEY')).toBe('fake-value');
    expect(await p.get('NOPE')).toBeNull();
  });

  it('is empty (every name null) when the file does not exist, and never reads process.env', async () => {
    process.env['ENVFILE_TEST_NAME'] = 'from-process';
    try {
      const p = new EnvFileProvider(join(tmpdir(), 'definitely-not-here', '.env'));
      expect(await p.get('ENVFILE_TEST_NAME')).toBeNull();
      expect(p.names()).toEqual([]);
    } finally {
      delete process.env['ENVFILE_TEST_NAME'];
    }
  });

  it('exposes names only, never values, for diagnostics', () => {
    const p = new EnvFileProvider(fileWith('K1=secretvalue\nK2=other\n'));
    expect(p.names()).toEqual(['K1', 'K2']);
    expect(JSON.stringify(p)).not.toContain('secretvalue');
    expect(String(p)).not.toContain('secretvalue');
  });
});
