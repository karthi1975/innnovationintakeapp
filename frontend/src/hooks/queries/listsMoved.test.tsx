/** M5 (QA-full-review-2026-12-23): after a person's step the queues must not show the old stage. Every staff write that can move a request marks the lists out of date. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { domainService } from '../../services/domainService.ts';
import { queueService } from '../../services/queueService.ts';
import { routingService } from '../../services/routingService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { workspaceService } from '../../services/workspaceService.ts';
import { useGovernanceActions, useReviewActions } from './useDomains.ts';
import { useWorkspaceActions } from './useWorkspace.ts';

afterEach(() => vi.restoreAllMocks());
const wrap =
  (qc: QueryClient) =>
  ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

type Writes = Record<string, { mutateAsync: (a: unknown) => Promise<unknown> }>;

/** Runs one write with its service answering, and says which lists were marked out of date. */
async function marked(hook: () => unknown, name: string, arg: unknown): Promise<string[]> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const spy = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
  const { result } = renderHook(() => hook(), { wrapper: wrap(qc) });
  await act(async () => {
    await (result.current as Writes)[name]!.mutateAsync(arg);
  });
  return spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
}

describe('a staff write marks the work queue and the domain queues out of date', () => {
  it.each([
    ['step', () => vi.spyOn(submissionService, 'transition').mockResolvedValue({ submission: {} } as never), { transitionId: 'toGovernance', expectedVersion: 3 }],
    ['undo', () => vi.spyOn(workspaceService, 'undo').mockResolvedValue({} as never), { expectedVersion: 3 }],
    ['assignToMe', () => vi.spyOn(queueService, 'assign').mockResolvedValue({ assignee: { oid: 'a', name: 'A' } } as never), { oid: 'a', expectedVersion: 3 }],
    [
      'decideRouting',
      () => vi.spyOn(routingService, 'decide').mockResolvedValue({ version: 4, routing: { rows: [] } } as never),
      { domain: 'security', body: { kind: 'override', routed: false, reason: 'No' } },
    ],
    [
      'addRouting',
      () => vi.spyOn(routingService, 'add').mockResolvedValue({ version: 4, routing: { rows: [] } } as never),
      { domains: ['data'], reason: 'Yes', expectedVersion: 3 },
    ],
    [
      'clearRouting',
      () => vi.spyOn(routingService, 'clear').mockResolvedValue({ version: 4, routing: { rows: [] } } as never),
      { domain: 'security', body: { kind: 'override', reason: 'Back' } },
    ],
    ['confirmRouting', () => vi.spyOn(routingService, 'confirm').mockResolvedValue({ version: 4, routing: { rows: [] } } as never), 3],
  ])('the coordinator page: %s', async (name, answer, arg) => {
    answer();
    const got = await marked(() => useWorkspaceActions('r1'), name, arg);
    expect(got).toContain('["queue"]');
    expect(got).toContain('["domainQueue"]');
  });

  it.each([
    ['assign', () => vi.spyOn(domainService, 'assign'), { oid: 'a', expectedVersion: 3 }],
    ['signOff', () => vi.spyOn(domainService, 'signOff'), { expectedVersion: 3 }],
    ['withdraw', () => vi.spyOn(domainService, 'withdraw'), { reason: 'Because', expectedVersion: 3 }],
  ])('the review page: %s', async (name, spy, arg) => {
    spy().mockResolvedValue({ review: { id: 'r1' } } as never);
    const got = await marked(() => useReviewActions('r1', 'security'), name, arg);
    expect(got).toContain('["queue"]');
    expect(got).toContain('["domainQueue"]');
  });

  it('the governance page: recording or reopening a decision', async () => {
    vi.spyOn(submissionService, 'transition').mockResolvedValue({ submission: {} } as never);
    const got = await marked(() => useGovernanceActions('r1'), 'record', { transitionId: 'recordDecision', expectedVersion: 3 });
    expect(got).toContain('["queue"]');
    expect(got).toContain('["domainQueue"]');
  });
});
