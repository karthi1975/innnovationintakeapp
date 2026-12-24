import { describe, expect, it } from 'vitest';
import { KeptText } from './useKeptText.ts';

describe('KeptText: words go back only into the step they were typed in (QA round 3, point 1)', () => {
  const step = { kind: 'foot', key: 'step:requestInfo' } as const;

  it('gives the words to the same key once, and to nobody else', () => {
    const k = new KeptText();
    k.fail('A message for Jamie.', step, 'foot:step:requestInfo');
    k.restore();
    // a different step opens first, while the reload is still running: it gets nothing
    expect(k.take('foot:step:disqualify')).toBeUndefined();
    expect(k.take('decide:security:false')).toBeUndefined();
    expect(k.take('foot:step:requestInfo')).toBe('A message for Jamie.');
    expect(k.take('foot:step:requestInfo')).toBeUndefined();
  });

  it('gives nothing before Reload was pressed', () => {
    const k = new KeptText();
    k.fail('Words', step, 'foot:step:requestInfo');
    expect(k.take('foot:step:requestInfo')).toBeUndefined();
  });

  it('a step for another domain does not get the words, so they are left to be shown to copy', () => {
    const k = new KeptText();
    k.fail('For Security', { kind: 'routing', step: { kind: 'decide', domain: 'security', routed: false } }, 'decide:security:false');
    k.restore();
    expect(k.take('decide:legal:false')).toBeUndefined();
    expect(k.unclaimed).toBe('For Security');
  });
});
