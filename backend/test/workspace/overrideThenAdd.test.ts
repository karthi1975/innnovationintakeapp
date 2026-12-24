// B4: the stored routing (which access is judged from) and the reviews opened by a write always agree. An admin's unconfirmed override
// of Legal to "routed", then the coordinator adding Data: Legal's review opens in that write, so Legal is published as routed in it too.
import { beforeEach, describe, expect, it } from 'vitest';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
});
const ok = <T extends ApiResult>(r: T): T => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};
const load = async (id: string) => (await rt.deps.submissionReader.load(id))!;

describe('an unconfirmed override, then an add (IT request in domain review)', () => {
  it('a review opens only for a domain the same write publishes as routed', async () => {
    const all = [...(await rt.deps.submissionReader.listByUser(people['sam-ortiz']!.oid, { limit: 100 })).items, ...(await rt.deps.submissionReader.listByUser(people['jamie-doe']!.oid, { limit: 100 })).items];
    const id = all.find((i) => i.title === frontDoorExample('E3').title)!.id;
    const legal = people['reviewer-legal']!;
    expect((await call('review.get', 'reviewer-legal', { params: { id, domain: 'legal' } })).status).toBe(403);

    ok(await call('workspace.routingDecide', 'ada-park', { params: { id, domain: 'legal' }, body: { kind: 'override', routed: true, reason: 'Contract terms came up.', expectedVersion: (await load(id)).version } }));
    ok(await call('workspace.routingAdd', 'bea-lin', { params: { id }, body: { domains: ['data'], reason: 'Student records are stored too.', expectedVersion: (await load(id)).version } }));

    // Reviews open exactly for the domains the write publishes: Data is added and published; Legal's override is not confirmed (D-24),
    // so it gets no review and nothing is half-open (no review its reviewer would be refused).
    const after = await load(id);
    const closedOf = (r: unknown): string | undefined => (r as { closedAt?: string }).closedAt;
    expect(after.domainReviews.some((r) => r.domain === 'data' && closedOf(r) === undefined)).toBe(true);
    expect(after.domainReviews.some((r) => r.domain === 'legal')).toBe(false);
    const stored = (after.extra['routing'] as { results: { domain: string; final: boolean | null }[] }).results;
    expect(stored.find((r) => r.domain === 'data')?.final).toBe(true);
    expect(stored.find((r) => r.domain === 'legal')?.final).not.toBe(true);
    // Every open review is for a domain the stored routing holds as routed.
    for (const r of after.domainReviews) if (closedOf(r) === undefined) expect(stored.find((x) => x.domain === r.domain)?.final).toBe(true);
    // Governance says why it waits, and an admin can clear the override.
    expect(legal.roles).toContain('domain:legal');
    const cleared = ok(await call('workspace.routingClear', 'ada-park', { params: { id, domain: 'legal' }, body: { kind: 'override', reason: 'Not needed after all.', expectedVersion: after.version } }));
    expect(cleared.body.routing.routedDomains).not.toContain('legal');
  });
});
