// D1 (QA ai-routing-adds): what a confirmed routing change publishes to the owner. The removed (or added) domain AND every domain that
// changes because of the count (Project Management) are refreshed together, with their reviews, in the same write; no OTHER unconfirmed
// change ever reaches the owner (D-24). Real routes over the in-memory table, the front-door seed (E4: Data, AI, Project Management).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthContext } from '@intake/shared/ports/models';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { toWorkflowSubmission } from '../../src/usecases/submissions/workflowSubmission.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let id: string;
let owner: string;

beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
  const spec = frontDoorExample('E4');
  owner = spec.owner;
  id = (await rt.deps.submissionReader.listByUser(people[owner]!.oid, { limit: 100 })).items.find((i) => i.title === spec.title)!.id;
});

const load = async () => toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);
const ownerView = async () => {
  const r = await call('submissions.get', owner, { params: { id } });
  expect(r.status).toBe(200);
  return r.body.view as { routing: { domain: string; routed: boolean; reason: string }[]; domainReviews: { domain: string; status: string }[]; history: { action: string; label: string; reason?: string; actor: string }[] };
};
const routedForOwner = async () => (await ownerView()).routing.filter((r) => r.routed).map((r) => r.domain).sort();
const reviewsForOwner = async () => (await ownerView()).domainReviews.map((r) => r.domain).sort();
const ok = <T extends ApiResult>(r: T): T => {
  if (r.status !== 200 && r.status !== 201) throw new Error(`expected 2xx, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};
const flagAndRemove = async (domain: string, reviewer: string, reason = 'Staff reason for taking it off.') => {
  const flag = ok(await call('review.flag', reviewer, { params: { id, domain }, body: { reason: 'Not for this domain.' } }));
  const fid = flag.body.id ?? flag.body.flag?.id;
  return ok(await call('workspace.resolveFlag', 'bea-lin', { params: { id, fid }, body: { resolution: 'remove', reason, expectedFlagVersion: flag.body.version, expectedVersion: (await load()).version } }));
};
const add = async (domains: string[]) => ok(await call('workspace.routingAdd', 'bea-lin', { params: { id }, body: { domains, reason: 'Needed too.', expectedVersion: (await load()).version } }));

describe('what the owner reads after a confirmed routing change in domain review', () => {
  it('sanity: the owner starts with Data, AI and Project Management routed and three reviews', async () => {
    expect(await routedForOwner()).toEqual(['ai', 'data', 'projectManagement']);
    expect(await reviewsForOwner()).toEqual(['ai', 'data', 'projectManagement']);
  });

  it('a flag "remove" that drops the count below two refreshes Project Management for the owner in the same write, and closes both reviews', async () => {
    await flagAndRemove('data', 'reviewer-data');
    expect(await routedForOwner()).toEqual(['ai']);
    const pm = (await ownerView()).routing.find((r) => r.domain === 'projectManagement');
    expect(pm?.routed ?? false).toBe(false);
    expect(pm?.reason ?? '').not.toMatch(/2 other IT domains/);
    const ws = await load();
    for (const d of ['data', 'projectManagement']) expect(ws.domainReviews.find((r) => r.domain === d), d).toHaveProperty('closedAt');
    expect(await reviewsForOwner()).toEqual(['ai']);
  });

  it('then a person\'s add brings Project Management back by count: the owner sees it routed and its review reopened', async () => {
    await flagAndRemove('data', 'reviewer-data');
    await add(['security']);
    expect(await routedForOwner()).toEqual(['ai', 'projectManagement', 'security']);
    expect(await reviewsForOwner()).toEqual(['ai', 'projectManagement', 'security']);
    const pm = (await ownerView()).routing.find((r) => r.domain === 'projectManagement');
    expect(pm?.reason).toMatch(/2 other IT domains/);
  });

  it('an unconfirmed override made by an admin before an add or a remove never reaches the owner, not even through the Project Management count', async () => {
    ok(await call('workspace.routingDecide', 'ada-park', { params: { id, domain: 'ai' }, body: { kind: 'override', routed: false, reason: 'UNCONFIRMED-ADMIN-DRAFT', expectedVersion: (await load()).version } }));
    await flagAndRemove('data', 'reviewer-data');
    // The draft would leave zero published domains; the owner still reads AI as routed, and Project Management by the published count (1: off).
    expect(await routedForOwner()).toEqual(['ai']);
    await add(['security']);
    // Published: AI (still routed for the owner) + Security = 2, so Project Management is back. The draft's removal of AI is not counted.
    expect(await routedForOwner()).toEqual(['ai', 'projectManagement', 'security']);
    expect(JSON.stringify(await ownerView())).not.toContain('UNCONFIRMED-ADMIN-DRAFT');
  });

  it('a person\'s add that raises the count turns Project Management on for the owner at once', async () => {
    await flagAndRemove('data', 'reviewer-data');
    expect(await routedForOwner()).toEqual(['ai']);
    await add(['architecture', 'security']);
    expect(await routedForOwner()).toEqual(['ai', 'architecture', 'projectManagement', 'security']);
  });

  it('confirm routing publishes every pending change at once (the BA\'s whole act)', async () => {
    ok(await call('workspace.routingDecide', 'ada-park', { params: { id, domain: 'ai' }, body: { kind: 'override', routed: false, reason: 'Confirmed together.', expectedVersion: (await load()).version } }));
    expect(await routedForOwner()).toEqual(['ai', 'data', 'projectManagement']);
    ok(await call('workspace.routingConfirm', 'ada-park', { params: { id }, body: { expectedVersion: (await load()).version } }));
    expect(await routedForOwner()).toEqual(['data']);
  });

  it('D5: the owner\'s history says the domain was removed, with no staff reason and no staff name', async () => {
    await flagAndRemove('data', 'reviewer-data', 'STAFF-ONLY-REMOVAL-WORDS');
    const line = (await ownerView()).history.find((h) => h.action === 'routing.removed');
    expect(line).toMatchObject({ label: 'IT domain removed: Data', actor: 'Staff' });
    expect(line).not.toHaveProperty('reason');
  });

  it('D5 question: the coordinator\'s removal reason reaches the owner only where D-24 (override reasons) and D-46 (a resolved flag) allow: the routing row and the resolved flag, not the history', async () => {
    await flagAndRemove('data', 'reviewer-data', 'STAFF-REMOVAL-REASON');
    const r = await call('submissions.get', owner, { params: { id } });
    const view = r.body.view as { routing: { domain: string; reason: string }[]; resolvedMisrouteFlags: { domain: string; resolution: { kind: string; reason: string } }[]; history: { reason?: string }[] };
    expect(view.routing.find((x) => x.domain === 'data')?.reason).toContain('STAFF-REMOVAL-REASON');
    expect(view.resolvedMisrouteFlags).toEqual([expect.objectContaining({ domain: 'data', resolution: { kind: 'remove', reason: 'STAFF-REMOVAL-REASON' } })]);
    expect(JSON.stringify(view.history)).not.toContain('STAFF-REMOVAL-REASON');
  });
});
