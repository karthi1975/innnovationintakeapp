/**
 * Review round 3 (M2, M3): what an own write moved is followed only by the rule the BACKEND really keeps, through one ordered queue.
 *  - a score reject moves nothing (backend review/score.ts:152-157); accept and edit move the review by one (score.ts:180);
 *  - a summary reject moves nothing (summary.ts:91); accept and edit move the REQUEST by one (summary.ts:107);
 *  - a door save moves the review only when it took it (autoAssign.ts:51), judged from the review as it was BEFORE the write was sent.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiStaffService } from '../services/aiStaffService.ts';
import { doorService } from '../services/doorService.ts';
import { useScoreDecision, useSummaryDecision } from './queries/useAiStaff.ts';
import { REVIEW_KEY } from './queries/useDomains.ts';
import { useDoorActions } from './queries/useDoors.ts';
import { recordBarAssign, recordOwnMove, resetSteps } from './stepRecord.ts';
import { useSeenVersion } from './useSeenVersion.ts';

beforeEach(resetSteps);
afterEach(() => vi.restoreAllMocks());
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrap =
  (qc: QueryClient) =>
  ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const REVIEW = 'review:security';

describe('M3a: one ordered queue, the bar included', () => {
  it('bar assign, then a score accepted, then the next write: seen follows both, in order', () => {
    const { result } = renderHook(() => useSeenVersion(1, 'r1', REVIEW));
    recordBarAssign('r1', 2, REVIEW);
    recordOwnMove('r1', { kind: 'exact', version: 3, sent: 2 }, REVIEW);
    expect(result.current.get()).toBe(3);
  });
  it('a score decision sent at a version other than the one seen is not followed', () => {
    const { result } = renderHook(() => useSeenVersion(1, 'r1', REVIEW));
    recordOwnMove('r1', { kind: 'exact', version: 3, sent: 2 }, REVIEW); // a colleague moved it to 2 meanwhile
    expect(result.current.get()).toBe(1);
  });
});

describe('M2: a score decision', () => {
  const setup = () => {
    const qc = client();
    const both = renderHook(() => ({ decide: useScoreDecision('r1', 'security'), seen: useSeenVersion(1, 'r1', REVIEW) }), { wrapper: wrap(qc) });
    return both;
  };
  it('reject moves nothing: no note, so a colleague change read before it is still refused afterwards', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideScore').mockResolvedValue({ version: 2 } as never); // the server answers with the review as it is
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'reject', expectedVersion: 2 }));
    expect(result.current.seen.get()).toBe(1);
  });
  it('accept sent at the version seen, answered one further: followed', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideScore').mockResolvedValue({ version: 2 } as never);
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'accept', expectedVersion: 1 }));
    expect(result.current.seen.get()).toBe(2);
  });
  it('accept sent at a newer version than the one seen (a colleague moved it): not followed', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideScore').mockResolvedValue({ version: 3 } as never);
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'edit', expectedVersion: 2 }));
    expect(result.current.seen.get()).toBe(1);
  });
});

describe('M3c: a summary decision moves the REQUEST version', () => {
  const setup = () => renderHook(() => ({ decide: useSummaryDecision('r1'), seen: useSeenVersion(6, 'r1') }), { wrapper: wrap(client()) });
  it('accept sent at the version seen, answered one further: followed, so Record decision is not refused', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideSummary').mockResolvedValue({ version: 7 } as never);
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'accept', expectedVersion: 6 }));
    expect(result.current.seen.get()).toBe(7);
  });
  it('reject moves nothing', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideSummary').mockResolvedValue({ version: 7 } as never);
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'reject', expectedVersion: 7 }));
    expect(result.current.seen.get()).toBe(6);
  });
  it('accept sent at a newer version than the one seen: not followed', async () => {
    const { result } = setup();
    vi.spyOn(aiStaffService, 'decideSummary').mockResolvedValue({ version: 8 } as never);
    await act(() => result.current.decide.mutateAsync({ suggestionId: 's', decision: 'accept', expectedVersion: 7 }));
    expect(result.current.seen.get()).toBe(6);
  });
});

describe('M3b: the first door save, judged from the review as it was when the write was sent', () => {
  const setup = () => {
    const qc = client();
    qc.setQueryData(REVIEW_KEY('r1', 'security'), { version: 1, assignedToMe: false });
    const both = renderHook(() => ({ doors: useDoorActions('r1'), seen: useSeenVersion(1, 'r1', REVIEW) }), { wrapper: wrap(qc) });
    return { qc, ...both };
  };
  it('another read lands before the save answers (the cache already shows it taken): still followed', async () => {
    const { qc, result } = setup();
    vi.spyOn(doorService, 'saveAnswers').mockImplementation(async () => {
      qc.setQueryData(REVIEW_KEY('r1', 'security'), { version: 2, assignedToMe: true }); // an unprompted read arrives first
      return {} as never;
    });
    await act(() => result.current.doors.saveAnswers.mutateAsync({ requirementId: 'x', answers: {} } as never));
    expect(result.current.seen.get()).toBe(2);
  });
  it('the re-read after the save failed, a later save with a good re-read: followed once', async () => {
    const { qc, result } = setup();
    const save = vi.spyOn(doorService, 'saveAnswers').mockResolvedValue({} as never);
    const refetch = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined); // the re-read fails: the cache stays at 1
    await act(() => result.current.doors.saveAnswers.mutateAsync({ requirementId: 'x', answers: {} } as never));
    expect(result.current.seen.get()).toBe(1);
    refetch.mockImplementation(async () => void qc.setQueryData(REVIEW_KEY('r1', 'security'), { version: 2, assignedToMe: true }));
    await act(() => result.current.doors.saveAnswers.mutateAsync({ requirementId: 'x', answers: {} } as never));
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.seen.get()).toBe(2);
  });
});
