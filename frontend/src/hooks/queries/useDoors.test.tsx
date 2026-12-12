import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { doorService } from '../../services/doorService.ts';
import { DOORS_QUERY_KEY, useDoorActions } from './useDoors.ts';
import { REVIEW_KEY } from './useDomains.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from './useWorkspace.ts';

afterEach(() => vi.restoreAllMocks());

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const spy = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useDoorActions('r1'), { wrapper });
  const invalidated = (): string[] => spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
  return { result, invalidated };
}

/** After a door write, the door list, the review (sign-off blockers) and the request's workspace are read again. */
describe('every door write refreshes what the screens show about it', () => {
  const expected = [DOORS_QUERY_KEY('r1'), ['review', 'r1'], WORKSPACE_SUBMISSION_KEY('r1'), WORKSPACE_VIEW_KEY('r1')].map((k) => JSON.stringify(k));

  const cases: Array<[string, (r: ReturnType<typeof setup>['result']) => Promise<unknown>]> = [
    ['an external form saved', (r) => { vi.spyOn(doorService, 'updateExternalForm').mockResolvedValue({} as never); return r.current.updateExternalForm.mutateAsync({ rid: 'x', body: {} as never }); }],
    ['answers saved ("Mark answered")', (r) => { vi.spyOn(doorService, 'saveAnswers').mockResolvedValue({} as never); return r.current.saveAnswers.mutateAsync({ requirementId: 'x', answers: {}, baseRevs: {} } as never); }],
    ['a requirement waived', (r) => { vi.spyOn(doorService, 'waive').mockResolvedValue({} as never); return r.current.waive.mutateAsync({ rid: 'x', body: {} as never }); }],
    ['a document issued', (r) => { vi.spyOn(doorService, 'issue').mockResolvedValue({} as never); return r.current.issue.mutateAsync({ rid: 'x', body: {} as never }); }],
    ['a result recorded elsewhere', (r) => { vi.spyOn(doorService, 'recordElsewhere').mockResolvedValue({} as never); return r.current.recordElsewhere.mutateAsync({ rid: 'x', body: {} as never }); }],
  ];
  it.each(cases)('%s', async (_name, run) => {
    const { result, invalidated } = setup();
    await act(async () => {
      await run(result);
    });
    for (const key of expected) expect(invalidated()).toContain(key);
  });

  it('uses the same review key the reviewer screen reads', () => {
    expect(JSON.stringify(REVIEW_KEY('r1', 'security')).startsWith(JSON.stringify(['review', 'r1']).slice(0, -1))).toBe(true);
  });
});
