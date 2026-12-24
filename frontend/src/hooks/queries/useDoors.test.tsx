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
  qc.setQueryData(DOORS_QUERY_KEY('r1'), { submissionId: 'r1', audience: 'staff', requirements: [], answers: { 'dq.b': 'other' }, answerRevs: { 'dq.a': 0, 'dq.b': 3 }, answersVersion: 1 });
  const invalidated = (): string[] => spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
  return { result, invalidated, qc };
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

describe('accepting an AI draft writes the accepted value and its revision into the overview now (W12)', () => {
  const decision = (id: string) => ({ answerRevs: { 'dq.a': 1, 'dq.b': 3 }, answersVersion: 2, suggestion: { id, questionId: 'dq.a', proposedValue: 'Encounter table' } });
  it('accept: the value and the revisions', async () => {
    vi.spyOn(doorService, 'decideSuggestion').mockResolvedValue(decision('s1') as never);
    const { result, qc } = setup();
    await act(async () => {
      await result.current.decideSuggestion.mutateAsync({ rid: 'x', sid: 's1', body: { decision: 'accept' } });
    });
    const o = qc.getQueryData<{ answers: Record<string, unknown>; answerRevs: Record<string, number> }>(DOORS_QUERY_KEY('r1'))!;
    expect(o.answers).toEqual({ 'dq.b': 'other', 'dq.a': 'Encounter table' });
    expect(o.answerRevs).toEqual({ 'dq.a': 1, 'dq.b': 3 });
  });
  it('edit: the edited value, not the draft', async () => {
    vi.spyOn(doorService, 'decideSuggestion').mockResolvedValue(decision('s1') as never);
    const { result, qc } = setup();
    await act(async () => {
      await result.current.decideSuggestion.mutateAsync({ rid: 'x', sid: 's1', body: { decision: 'edit', editedValue: 'Edited table' } });
    });
    expect(qc.getQueryData<{ answers: Record<string, unknown> }>(DOORS_QUERY_KEY('r1'))!.answers['dq.a']).toBe('Edited table');
  });
  it('reject: nothing is written into the answers', async () => {
    vi.spyOn(doorService, 'decideSuggestion').mockResolvedValue(decision('s1') as never);
    const { result, qc } = setup();
    await act(async () => {
      await result.current.decideSuggestion.mutateAsync({ rid: 'x', sid: 's1', body: { decision: 'reject' } });
    });
    expect(qc.getQueryData<{ answers: Record<string, unknown> }>(DOORS_QUERY_KEY('r1'))!.answers).toEqual({ 'dq.b': 'other' });
  });
  it('R1: only the decided question\'s revision is stored, with its value: another question keeps the revision its shown value has', async () => {
    // A colleague has answered dq.b (revision 7 on the server); the overview shown still has dq.b at revision 3.
    vi.spyOn(doorService, 'decideSuggestion').mockResolvedValue({ answerRevs: { 'dq.a': 1, 'dq.b': 7 }, answersVersion: 9, suggestion: { id: 's1', questionId: 'dq.a', proposedValue: 'Encounter table' } } as never);
    const { result, qc } = setup();
    await act(async () => {
      await result.current.decideSuggestion.mutateAsync({ rid: 'x', sid: 's1', body: { decision: 'accept' } });
    });
    const o = qc.getQueryData<{ answerRevs: Record<string, number>; answersVersion: number }>(DOORS_QUERY_KEY('r1'))!;
    expect(o.answerRevs).toEqual({ 'dq.a': 1, 'dq.b': 3 });
    expect(o.answersVersion).toBe(1);
  });
});
