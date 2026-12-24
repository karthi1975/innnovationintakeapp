// R3: a domain the request is no longer routed to at "Send to domain review" keeps its review closed, and its reviewer loses access;
// a stored review that an older send left open for such a domain gives no access either.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeWorld, ok, readyForDomains, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

const reviewsOf = async (id: string) => (await w.rt.deps.submissionReader.load(id))!.domainReviews as { domain: string; closedAt?: string; status: string }[];

async function sentWithSecurity(): Promise<string> {
  const id = await readyForDomains(w, { facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10 } });
  ok(await transition(w, id, 'bea', 'sendToDomains'));
  return id;
}

describe('dropping a routed domain on a second send', () => {
  it('keeps its review closed after a reload, so the reviewer cannot read or sign it any more', async () => {
    const id = await sentWithSecurity();
    expect((await reviewsOf(id)).map((r) => r.domain)).toContain('security');
    expect((await w.call('review.get', 'dana', { params: { id, domain: 'security' } })).status).toBe(200);

    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Security is not needed after all.' }));
    ok(await w.call('workspace.routingDecide', 'bea', { params: { id, domain: 'security' }, body: { kind: 'override', routed: false, reason: 'Not needed.', expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'bea', 'sendToDomains'));

    const security = (await reviewsOf(id)).find((r) => r.domain === 'security');
    expect(security?.closedAt).toBeDefined();
    expect((await w.call('review.get', 'dana', { params: { id, domain: 'security' } })).status).toBe(403);
    expect((await w.call('submissions.get', 'dana', { params: { id } })).status).toBe(403);
    const stillRouted = (await reviewsOf(id)).filter((r) => r.closedAt === undefined).map((r) => r.domain);
    expect(stillRouted).not.toContain('security');
  });

  it('an open review stored for a domain the routing does not include (left by an older send) gives no access and cannot be signed', async () => {
    const id = await sentWithSecurity();
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Security is not needed after all.' }));
    ok(await w.call('workspace.routingDecide', 'bea', { params: { id, domain: 'security' }, body: { kind: 'override', routed: false, reason: 'Not needed.', expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'bea', 'sendToDomains'));
    // Rewrite what the old code stored: the dropped review open again.
    const agg = (await w.rt.deps.submissionReader.load(id))!;
    const reopened = { ...agg, domainReviews: agg.domainReviews.map((r) => (r.domain === 'security' ? (({ closedAt: _c, ...rest }) => (void _c, rest))(r as typeof r & { closedAt?: string }) : r)) };
    await w.rt.deps.submissionWriter.commit(reopened as never, agg.version, []);
    expect((await w.call('review.get', 'dana', { params: { id, domain: 'security' } })).status).toBe(403);
    expect((await w.call('review.signOff', 'dana', { params: { id, domain: 'security' }, body: { expectedVersion: 0 } })).status).toBe(403);
    expect((await w.call('submissions.get', 'dana', { params: { id } })).status).toBe(403);
    const queue = ok(await w.call('review.queue', 'dana', { params: { typeId: 'innovation', domain: 'security' }, query: { status: 'awaiting' } })).body;
    expect(queue.items.map((i: { id: string }) => i.id)).not.toContain(id);
  });
});
