// R12: confirming a draft score and deciding the draft are one write. A reviewer who rejects the draft in the meantime makes the
// confirmation fail; the review is never left holding a score the suggestion says was rejected.
import { describe, expect, it } from 'vitest';
import { ask, inDomainReview, makeStaffWorld, ok, reviewOf, suggestionsOf } from '../ai/staffWorld.ts';

describe('a score confirmed while the draft is rejected', () => {
  it('fails with 409 and leaves no score on the review; the draft stays rejected', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const view = ok(await w.call('scores.get', 'dana', { params: { id, domain: 'security' } })).body;

    // Between the confirming reviewer reading the draft and writing the score, another reviewer rejects the draft.
    const realGetJob = w.rt.deps.aiJobs.getJob.bind(w.rt.deps.aiJobs);
    let rejected = false;
    w.rt.deps.aiJobs.getJob = async (submissionId, jobId) => {
      if (!rejected) {
        rejected = true;
        await w.rt.deps.aiSuggestions.decide(id, view.draft.suggestionId, { by: 'someone-else', at: '2027-01-01T00:00:00.000Z', accepted: false, outcome: 'rejected' });
      }
      return realGetJob(submissionId, jobId);
    };

    const r = await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version } });
    expect(r.status).toBe(409);
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
    const [s] = await suggestionsOf(w, id, 'domainScore');
    expect(s!.decision).toMatchObject({ outcome: 'rejected', accepted: false });
  });

  it('the normal path still writes the score and the decision together', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const view = ok(await w.call('scores.get', 'dana', { params: { id, domain: 'security' } })).body;
    ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version } }));
    expect((await reviewOf(w, id, 'security')).assessment).toMatchObject({ score: 3, suggestionId: view.draft.suggestionId });
    const [s] = await suggestionsOf(w, id, 'domainScore');
    expect(s!.decision).toMatchObject({ outcome: 'accepted', accepted: true });
  });
});
