import { describe, expect, it } from 'vitest';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { makeAggregate } from '../../../test/helpers/aggregates.ts';
import { toAggregate, toWorkflowSubmission } from './workflowSubmission.ts';

const full: SubmissionAggregate = makeAggregate({
  id: 'ID1',
  stage: 'moreInfo',
  previousStage: 'triage',
  reference: 'INN-2026-0001',
  assignee: { oid: 'ba-1', name: 'Bea Lin' },
  extra: {
    followUps: [{ id: 'fu.1', label: 'How many?', type: 'longText', status: 'sent' }],
    visibleAnswers: { 'strat.problem': { value: 'p', publishedAt: '2026-01-05T10:00:00.000Z', by: 'Bea Lin' } },
    answerMeta: { 'strat.problem': { pendingPublish: true } },
    infoRequest: { message: 'More please', askedQuestionIds: [], followUpIds: [], by: { oid: 'ba-1', name: 'Bea Lin' }, at: '2026-01-05T11:00:00.000Z' },
    decisionSeenAt: '2026-01-06T00:00:00.000Z',
    someFutureField: { keep: 'me' },
  },
  domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T12:00:00.000Z' }],
});

describe('aggregate <-> workflow submission', () => {
  it('lifts the known extras to the flat shape and keeps unknown ones under extra', () => {
    const ws = toWorkflowSubmission(full);
    expect(ws.followUps).toHaveLength(1);
    expect(ws.visibleAnswers['strat.problem']?.value).toBe('p');
    expect(ws.infoRequest?.message).toBe('More please');
    expect(ws.decisionSeenAt).toBe('2026-01-06T00:00:00.000Z');
    expect(ws.extra).toEqual({ someFutureField: { keep: 'me' } });
    expect(ws.misrouteFlags).toEqual([]);
    expect(ws.domainReviews[0]?.domain).toBe('security');
  });

  it('round-trips a fully populated aggregate unchanged', () => {
    expect(toAggregate(toWorkflowSubmission(full))).toEqual(full);
  });

  it('round-trips a minimal aggregate unchanged (empty extras stay absent)', () => {
    const min = makeAggregate({ extra: {} });
    const ws = toWorkflowSubmission(min);
    expect(ws.followUps).toEqual([]);
    expect(ws.visibleAnswers).toEqual({});
    expect(toAggregate(ws)).toEqual(min);
  });

  it('round-trips the other way: workflow submission -> aggregate -> workflow submission', () => {
    const ws = toWorkflowSubmission(full);
    expect(toWorkflowSubmission(toAggregate(ws))).toEqual(ws);
  });

  it('does not store the misroute flags on the aggregate (they are separate items) and does not share objects', () => {
    const ws = toWorkflowSubmission(full, [{ id: 'f1', domain: 'security', reason: 'r', by: { oid: 'o', name: 'n' }, at: '2026-01-05T00:00:00.000Z', status: 'open' }]);
    expect(ws.misrouteFlags).toHaveLength(1);
    expect(toAggregate(ws).extra).not.toHaveProperty('misrouteFlags');
    ws.followUps.push({ id: 'fu.2', label: 'x', type: 'yesNo', status: 'approved' });
    expect((full.extra['followUps'] as unknown[]).length).toBe(1);
  });
});
