// The newly served workflow steps, for every persona (ARCH "Authorization": Transition row). Wrong role is 403 and no
// sign-in is 401; the right role on a request that is not ready is a 409 with reasons.
import { describe, expect, it } from 'vitest';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { makeAggregate } from '../helpers/aggregates.ts';
import { PEOPLE_RV, makeReviewWorld } from './world.ts';

type Who = 'sam' | 'jamie' | 'bea' | 'dana' | 'lena' | 'ada' | undefined;
const PERSONAS: Who[] = [undefined, 'sam', 'jamie', 'bea', 'dana', 'lena', 'ada'];

interface Step {
  id: string;
  stage: string;
  /** Who may run it, and what they get on this record. */
  allowed: Partial<Record<NonNullable<Who>, number>>;
  body?: Record<string, unknown>;
}

const STEPS: Step[] = [
  // Reviews unsigned: the right roles are refused with reasons (409), not forbidden.
  { id: 'toGovernance', stage: 'domainReview', allowed: { bea: 409, ada: 409 }, body: { governanceBodyId: 'dec' } },
  { id: 'backToAssessment', stage: 'domainReview', allowed: { bea: 200, ada: 200 }, body: { reason: 'Please look again.' } },
  { id: 'recordDecision', stage: 'governance', allowed: { bea: 409, ada: 409 } },
  { id: 'reopen', stage: 'decided', allowed: { ada: 200 }, body: { reason: 'New facts.' } },
];

describe('route sweep: the review and governance steps', () => {
  for (const step of STEPS) {
    it(`${step.id}: 401 signed out, 403 for the wrong role, ${Object.keys(step.allowed).join(' and ')} allowed to try`, async () => {
      const w = await makeReviewWorld();
      const failures: string[] = [];
      for (const who of PERSONAS) {
        const rec: SubmissionAggregate = makeAggregate({
          stage: step.stage,
          previousStage: 'assessment',
          submitter: { oid: PEOPLE_RV['sam']!.oid, name: 'Sam Ortiz', email: 'sam@example.test' },
          extra: { routing: { computedAt: '2026-01-05T09:00:00.000Z', results: [{ domain: 'security', domainLabel: 'Security', final: true, finalReason: 'x' }] } },
          domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }],
        });
        await w.rt.deps.submissionWriter.create(rec, []);
        // An open flag makes the move to governance not ready for everyone allowed to try it (answers alone route nothing here).
        await w.rt.deps.submissionWriter.putFlag(rec.id, { flag: { id: `F${rec.id.slice(1)}`, domain: 'security', reason: 'Not ours.', by: { oid: 'x', name: 'Rev' }, at: '2026-01-05T09:00:00.000Z', status: 'open', version: 0 }, expectedVersion: null }, []);
        const r = await w.call('submissions.transition', who, { params: { id: rec.id }, body: { transitionId: step.id, expectedVersion: 1, ...step.body } });
        const expected = who === undefined ? 401 : (step.allowed[who] ?? 403);
        if (r.status !== expected) failures.push(`${step.id} as ${who ?? 'nobody'}: expected ${expected}, got ${r.status} ${JSON.stringify(r.body)}`);
        if (expected === 409) expect(r.body.error.blockedBy?.length, `${step.id} as ${who} names its reasons`).toBeGreaterThan(0);
      }
      expect(failures).toEqual([]);
    });
  }
});
