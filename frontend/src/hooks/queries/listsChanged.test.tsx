import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { listsChanged } from './listsChanged.ts';

describe('listsChanged', () => {
  it('marks the work list, the stage lists, the domain queue and its fold as out of date, and nothing else', async () => {
    const qc = new QueryClient();
    const keys = [
      ['queue', 'innovation', 'work', false],
      ['queue', 'innovation', 'page', 'triage'],
      ['domainQueue', 'innovation', 'security', 'work'],
      ['domainQueue', 'innovation', 'security', 'signedOff', 'first'],
      ['domainQueue', 'innovation', 'security', 'awaiting', 'first'],
    ] as const;
    for (const k of keys) qc.setQueryData(k, {});
    qc.setQueryData(['review', 'r1', 'security'], {});
    await listsChanged(qc);
    for (const k of keys) expect(qc.getQueryState(k)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(['review', 'r1', 'security'])?.isInvalidated).toBe(false);
  });
});
