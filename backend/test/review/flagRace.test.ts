// M4: a misroute flag raised between the analyst's load and the move to governance must block that move (D-46).
import { describe, expect, it } from 'vitest';
import { raiseMisrouteFlag } from '../../src/usecases/workspace/index.ts';
import { runTransition } from '../../src/usecases/submissions/index.ts';
import { PEOPLE_WS, versionOf } from '../workspace/world.ts';
import { inReview, makeReviewWorld, signAll } from './world.ts';

describe('a flag raised during the move to governance', () => {
  it('fails the move (409) and leaves the request in domain review; without the race the same move succeeds', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await signAll(w, id);
    const bea = PEOPLE_WS['bea']!;
    const input = async () => ({ transitionId: 'toGovernance', expectedVersion: await versionOf(w, id), governanceBodyId: 'dec' });

    // The reviewer's flag lands after the BA's use-case loaded the request, just before its commit.
    let raised = false;
    const racing = {
      ...w.rt.deps,
      submissionWriter: {
        ...w.rt.deps.submissionWriter,
        commit: async (...args: Parameters<typeof w.rt.deps.submissionWriter.commit>) => {
          if (!raised) {
            raised = true;
            await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
          }
          return w.rt.deps.submissionWriter.commit(...args);
        },
      },
    };
    const v = await versionOf(w, id);
    await expect(runTransition(racing, bea, id, await input())).rejects.toSatisfy((e) => e instanceof Error && e.name === 'ConflictError');
    expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('domainReview');
    expect(await versionOf(w, id)).toBe(v);
    // Now the BA reloads and sees the open flag: the engine itself refuses.
    const again = await w.call('submissions.transition', 'bea', { params: { id }, body: await input() });
    expect(again.status).toBe(409);
    expect(JSON.stringify(again.body)).toMatch(/misrouted/);
  });

  it('with no flag raised, the move succeeds (the guard does not get in the way)', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await signAll(w, id);
    const r = await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'toGovernance', expectedVersion: await versionOf(w, id), governanceBodyId: 'dec' } });
    expect(r.status).toBe(200);
  });
});
