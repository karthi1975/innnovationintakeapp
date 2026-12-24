/** What the workspace hooks keep in the cache, and what they never take from a response. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routingService } from '../../services/routingService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { useWorkspaceActions, useWorkspaceSubmission, WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from './useWorkspace.ts';

afterEach(() => vi.restoreAllMocks());
const clientWrapper =
  (qc: QueryClient) =>
  ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

describe("a response never writes the view's own version (R1 rule: a revision goes in only with the value it belongs to)", () => {
  it("confirming routing patches the routing and leaves the view's version as it was read", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(WORKSPACE_VIEW_KEY('r1'), { version: 5, routing: { rows: [] }, misrouteFlags: [] });
    vi.spyOn(routingService, 'confirm').mockResolvedValue({ version: 6, routing: { rows: ['x'] } } as never);
    const { result } = renderHook(() => useWorkspaceActions('r1'), { wrapper: clientWrapper(qc) });
    vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    await act(async () => {
      await result.current.confirmRouting.mutateAsync(5);
    });
    const v = qc.getQueryData<{ version: number; routing: unknown }>(WORKSPACE_VIEW_KEY('r1'))!;
    expect(v.routing).toEqual({ rows: ['x'] });
    expect(v.version).toBe(5);
  });
});

describe('what the IT domains need is read again whenever the routing changes (QA round 3, point 4: the fold count was stale after a removal)', () => {
  it.each([
    ['decideRouting', 'decide', { domain: 'security', body: { kind: 'override', routed: false, reason: 'No' } }],
    ['clearRouting', 'clear', { domain: 'security', body: { kind: 'override', reason: 'Back' } }],
    ['confirmRouting', 'confirm', 5],
  ])('%s invalidates the doors overview', async (name, method, arg) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(WORKSPACE_VIEW_KEY('r1'), { version: 5, routing: { rows: [] }, misrouteFlags: [] });
    vi.spyOn(routingService, method as 'confirm').mockResolvedValue({ version: 6, routing: { rows: [] } } as never);
    const { result } = renderHook(() => useWorkspaceActions('r1'), { wrapper: clientWrapper(qc) });
    const spy = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    await act(async () => {
      await (result.current as unknown as Record<string, { mutateAsync: (a: unknown) => Promise<unknown> }>)[name]!.mutateAsync(arg);
    });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['doors', 'r1'] });
  });
});

describe('the request read when the page opens', () => {
  it('a failed read made since opening does not fall back to the copy cached before', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(WORKSPACE_SUBMISSION_KEY('r1'), { audience: 'staff', version: 1, submission: { answers: { a: 'old' } } });
    vi.spyOn(submissionService, 'get').mockRejectedValue(new Error('down'));
    const { result } = renderHook(() => useWorkspaceSubmission('r1'), { wrapper: clientWrapper(qc) });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
