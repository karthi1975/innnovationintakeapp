import { describe, expect, it } from 'vitest';
import { ProcessEnvProvider } from './processEnv.ts';

const FAKE = 'fake-test-marker-value';

describe('ProcessEnvProvider', () => {
  it('returns only the names it was given', async () => {
    const p = new ProcessEnvProvider({ LLM_API_KEY: FAKE, OTHER: 'x' }, ['LLM_API_KEY']);
    expect(await p.get('LLM_API_KEY')).toBe(FAKE);
    expect(await p.get('OTHER')).toBeNull();
  });

  it('treats a missing or empty value as null', async () => {
    const p = new ProcessEnvProvider({ LLM_API_KEY: '' }, ['LLM_API_KEY', 'NOPE']);
    expect(await p.get('LLM_API_KEY')).toBeNull();
    expect(await p.get('NOPE')).toBeNull();
  });

  it('lists names that are set, and never shows a value when serialised or printed', () => {
    const p = new ProcessEnvProvider({ LLM_API_KEY: FAKE }, ['LLM_API_KEY', 'NOPE']);
    expect(p.names()).toEqual(['LLM_API_KEY']);
    expect(JSON.stringify(p)).not.toContain(FAKE);
    expect(String(p)).not.toContain(FAKE);
  });

  it('copies the values at construction', async () => {
    const env: Record<string, string | undefined> = { LLM_API_KEY: FAKE };
    const p = new ProcessEnvProvider(env, ['LLM_API_KEY']);
    delete env['LLM_API_KEY'];
    expect(await p.get('LLM_API_KEY')).toBe(FAKE);
  });
});
