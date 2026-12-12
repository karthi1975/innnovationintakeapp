import { describe, expect, it, vi } from 'vitest';
import { decideSmokeStart, smokePlan, SMOKE_HOW_TO_RUN } from './consent.ts';

const ADDRESS = 'http://127.0.0.1:3001';

describe('the smoke test never touches a running app silently', () => {
  it('says in plain words which address, the one request it adds, and the two switches it turns on and back off', () => {
    const text = smokePlan(ADDRESS).join('\n');
    expect(text).toContain(ADDRESS);
    expect(text).toContain('adds one request titled "Smoke test <time>"');
    expect(text).toMatch(/AI switch.*virus-check switch.*back off/s);
    expect(text).toMatch(/never resets/i);
  });

  it('goes ahead without asking when --yes is given', async () => {
    const ask = vi.fn();
    expect(await decideSmokeStart({ address: ADDRESS, yes: true, interactive: false, ask })).toEqual({ go: true });
    expect(ask).not.toHaveBeenCalled();
  });

  it('without --yes and not in a terminal, changes nothing and says how to run it', async () => {
    const ask = vi.fn();
    const decision = await decideSmokeStart({ address: ADDRESS, yes: false, interactive: false, ask });
    expect(decision).toEqual({ go: false, message: expect.stringContaining(SMOKE_HOW_TO_RUN) });
    expect(SMOKE_HOW_TO_RUN).toContain('--yes');
    expect(ask).not.toHaveBeenCalled();
  });

  it.each(['yes', ' YES ', 'y'])('in a terminal, goes ahead when the person types %j', async (typed) => {
    const decision = await decideSmokeStart({ address: ADDRESS, yes: false, interactive: true, ask: async () => typed });
    expect(decision).toEqual({ go: true });
  });

  it.each(['', 'no', 'maybe', 'yes please'])('in a terminal, does nothing for anything else (%j)', async (typed) => {
    const decision = await decideSmokeStart({ address: ADDRESS, yes: false, interactive: true, ask: async () => typed });
    expect(decision.go).toBe(false);
  });
});
