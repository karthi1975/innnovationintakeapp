// C5 (B4, misroute part): resolving a flag with "remove" closes the removed domain's review, and only the reviews of domains that are
// no longer routed in the PUBLISHED routing. Another domain's unconfirmed admin override is not published (D-24), so that domain's
// review stays open, though the live routing already leaves it out.
import { beforeEach, describe, expect, it } from 'vitest';
import { raiseMisrouteFlag } from '../../src/usecases/workspace/index.ts';
import { makeWorld, ok, PEOPLE_WS, readyForDomains, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

describe('"remove" closes reviews by the published routing, not the live one', () => {
  it('keeps the review of a domain with an unconfirmed "not routed" override open, and closes only the removed domain', async () => {
    const id = await readyForDomains(w, { facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10 } });
    ok(await transition(w, id, 'bea', 'sendToDomains'));
    const closedOf = async (domain: string) => {
      const r = (await w.rt.deps.submissionReader.load(id))!.domainReviews.find((x) => x.domain === domain);
      expect(r).toBeDefined();
      return (r as unknown as { closedAt?: string }).closedAt;
    };
    expect(await closedOf('ai')).toBeUndefined();

    // An admin takes AI off live routing; nobody confirms it.
    ok(await w.call('workspace.routingDecide', 'ada', { params: { id, domain: 'ai' }, body: { kind: 'override', routed: false, reason: 'Draft only.', expectedVersion: await versionOf(w, id) } }));
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    ok(await w.call('workspace.resolveFlag', 'bea', { params: { id, fid: f.id }, body: { resolution: 'remove', reason: 'Agreed.', expectedVersion: await versionOf(w, id) } }));

    expect(await closedOf('security')).toBeDefined();
    // AI is still routed in what was published, so its reviewer keeps a review to act on.
    expect(await closedOf('ai')).toBeUndefined();
  });
});
