import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateTransition } from '@intake/shared/engine/workflow/index';
import { can } from '@intake/shared/policy/index';
import { DomainError } from '../../src/http/domainError.ts';
import { loadSubmission } from '../../src/usecases/submissions/access.ts';
import { raiseMisrouteFlag } from '../../src/usecases/workspace/index.ts';
import { makeWorld, ok, PEOPLE_WS, readyForDomains, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

/** A request in domain review with Security, AI and Project Management routed. */
async function inReview(): Promise<string> {
  const id = await readyForDomains(w, { facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10 } });
  ok(await transition(w, id, 'bea', 'sendToDomains'));
  return id;
}
const resolve = (id: string, fid: string, who: string, body: Record<string, unknown>) => w.call('workspace.resolveFlag', who, { params: { id, fid }, body });
const flagsOf = async (id: string) => w.rt.deps.submissionReader.listMisrouteFlags(id);

describe('misroute flags (D-46)', () => {
  it('a reviewer of a routed domain can raise one (use-case); it is stored with its own version and does not change the request version', async () => {
    const id = await inReview();
    const before = await versionOf(w, id);
    const flag = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'This is inside an existing service.' });
    expect(flag).toMatchObject({ domain: 'security', status: 'open', reason: 'This is inside an existing service.', by: { name: 'Dana Cho' } });
    expect(await versionOf(w, id)).toBe(before);
    expect(await flagsOf(id)).toHaveLength(1);
    expect((await w.rt.deps.submissionReader.history(id, { staff: true })).items.find((e) => e.action === 'misrouteFlagRaised')).toMatchObject({ visibility: 'staff', domain: 'security' });
  });

  it('only a reviewer of that routed domain may raise one: a BA, a submitter and another domain get 403', async () => {
    const id = await inReview();
    for (const [who, domain] of [['bea', 'security'], ['sam', 'security'], ['lena', 'security'], ['dana', 'legal']] as const) {
      await expect(raiseMisrouteFlag(w.rt.deps, PEOPLE_WS[who]!, id, domain, { reason: 'x' }), `${who} ${domain}`).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(await flagsOf(id)).toEqual([]);
    await expect(raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: '   ' })).rejects.toBeInstanceOf(DomainError);
  });

  it('hides nothing from the BA, hides everything from the submitter while open, and blocks governance', async () => {
    const id = await inReview();
    await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'A private concern.' });
    const bea = ok(await w.call('workspace.view', 'bea', { params: { id } })).body;
    expect(bea.misrouteFlags).toEqual([expect.objectContaining({ domain: 'security', domainLabel: 'Security', status: 'open', reason: 'A private concern.' })]);
    const staffRecord = ok(await w.call('submissions.get', 'bea', { params: { id } })).body.submission;
    expect(staffRecord.misrouteFlags).toHaveLength(1);
    const sam = ok(await w.call('submissions.get', 'sam', { params: { id } })).body;
    expect(JSON.stringify(sam)).not.toContain('A private concern.');
    expect(sam.view.resolvedMisrouteFlags).toEqual([]);
    const loaded = await loadSubmission(w.rt.deps, id);
    const d = evaluateTransition(loaded.def, loaded.ws, PEOPLE_WS['bea']!, 'toGovernance', {});
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reasons.join(' ')).toMatch(/Security flagged this request as misrouted/);
    const attention = await w.rt.deps.attention.list({ oid: 'x', roles: ['ba'] });
    expect(attention.some((a) => a.kind === 'misrouteFlag' && a.submissionId === id)).toBe(true);
  });

  it('"keep": the BA resolves it with a reason, routing is unchanged, and the submitter then sees the resolved flag', async () => {
    const id = await inReview();
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    const routedBefore = ok(await w.call('workspace.routingPreview', 'bea', { params: { id } })).body.routedDomains;
    const noReason = await resolve(id, f.id, 'bea', { resolution: 'keep', reason: '  ', expectedVersion: await versionOf(w, id) });
    expect(noReason.status).toBe(400);
    const r = ok(await resolve(id, f.id, 'bea', { resolution: 'keep', reason: 'The new data flow still needs Security.', expectedVersion: await versionOf(w, id) }));
    expect(r.body.flag).toMatchObject({ id: f.id, status: 'resolved', resolution: { kind: 'keep', reason: 'The new data flow still needs Security.', by: { name: 'Bea Lin' } } });
    expect(r.body.routing.routedDomains).toEqual(routedBefore);
    const sam = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(sam.resolvedMisrouteFlags).toEqual([expect.objectContaining({ domain: 'security', resolution: { kind: 'keep', reason: 'The new data flow still needs Security.' } })]);
    const loaded = await loadSubmission(w.rt.deps, id);
    const d = evaluateTransition(loaded.def, loaded.ws, PEOPLE_WS['bea']!, 'toGovernance', {});
    if (!d.allowed) expect(d.reasons.join(' ')).not.toMatch(/misrouted/);
    const attention = await w.rt.deps.attention.list({ oid: 'x', roles: ['ba'] });
    expect(attention.some((a) => a.kind === 'misrouteFlag' && a.submissionId === id)).toBe(false);
  });

  it('"remove": the domain is taken off the request in the same write, the review is closed, and the submitter sees the new routing', async () => {
    const id = await inReview();
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    const r = ok(await resolve(id, f.id, 'bea', { resolution: 'remove', reason: 'Agreed: covered by an existing service.', expectedVersion: await versionOf(w, id) }));
    expect(r.body.routing.routedDomains).not.toContain('security');
    expect(r.body.routing.rows.find((x: { domain: string }) => x.domain === 'security')).toMatchObject({ routed: false, override: { routed: false, reason: 'Agreed: covered by an existing service.' } });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect((stored.extra['overrides'] as Record<string, unknown>)['security']).toMatchObject({ routed: false });
    expect(stored.domainReviews.find((x) => x.domain === 'security')).toHaveProperty('closedAt');
    expect((await flagsOf(id))[0]).toMatchObject({ status: 'resolved', resolution: { kind: 'remove' } });
    const sam = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(sam.routing.find((x: { domain: string }) => x.domain === 'security')).toMatchObject({ routed: false });
    expect(sam.routing.find((x: { domain: string }) => x.domain === 'security').reason).toContain('Agreed: covered by an existing service.');
    // Routing stays confirmed: the BA's own resolution is the confirmation.
    expect(r.body.routing.confirmation.state).toBe('confirmed');
  });

  it('"remove" never publishes an unconfirmed override made after confirmation: the submitter sees routing as last confirmed plus the removal (H2, D-24)', async () => {
    const id = await inReview();
    const before = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.routing as { domain: string; routed: boolean; reason: string }[];
    // An admin changes another domain's override while reviews are open: not confirmed, staff only.
    ok(await w.call('workspace.routingDecide', 'ada', { params: { id, domain: 'ai' }, body: { kind: 'override', routed: false, reason: 'UNCONFIRMED-ADMIN-DRAFT', expectedVersion: await versionOf(w, id) } }));
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    ok(await resolve(id, f.id, 'bea', { resolution: 'remove', reason: 'Agreed: covered elsewhere.', expectedVersion: await versionOf(w, id) }));
    const sam = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(JSON.stringify(sam)).not.toContain('UNCONFIRMED-ADMIN-DRAFT');
    const row = (d: string) => sam.routing.find((x: { domain: string }) => x.domain === d);
    expect(row('ai')).toEqual(before.find((x) => x.domain === 'ai'));
    expect(row('security')).toMatchObject({ routed: false });
    expect(row('security').reason).toContain('Agreed: covered elsewhere.');
  });

  it('a reviewer of the removed domain is refused (403) on every AI route and by `can()` for direct callers; a reviewer of a domain that stays is not (M1)', async () => {
    const id = await inReview();
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    const calls = (who: string) =>
      [
        w.call('ai.getJob', who, { params: { id, jobId: 'J1' } }),
        w.call('ai.listSuggestions', who, { params: { id } }),
        w.call('ai.decideSuggestion', who, { params: { id, sid: 'S1' }, body: { decision: 'reject' } }),
        w.call('ai.decideSuggestionsBatch', who, { params: { id }, body: { expectedVersion: 1, decisions: [{ suggestionId: 'S1', decision: 'reject' }] } }),
        w.call('ai.requestJob', who, { params: { id }, body: { task: 'domainScore', domain: 'security' } }),
      ];
    // Before the removal Security's reviewer is let in (404: the job and suggestion do not exist; not 403).
    expect((await Promise.all(calls('dana'))).slice(0, 3).map((r) => r.status)).toEqual([404, 200, 404]);
    ok(await resolve(id, f.id, 'bea', { resolution: 'remove', reason: 'Agreed.', expectedVersion: await versionOf(w, id) }));
    expect((await Promise.all(calls('dana'))).map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
    const loaded = await loadSubmission(w.rt.deps, id);
    for (const action of ['readSubmission', 'downloadAttachment', 'exportRequest'] as const) expect(can(action, PEOPLE_WS['dana']!, { submission: loaded.ws }).allowed, action).toBe(false);
    // The AI reviewer's domain stays.
    expect(can('readSubmission', { ...PEOPLE_WS['dana']!, roles: ['domain:ai'] }, { submission: loaded.ws }).allowed).toBe(true);
  });

  it('is refused for a flag already resolved (409), an unknown flag (404), a stale version (409); and 403 for reviewers and submitters', async () => {
    const id = await inReview();
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    const body = () => versionOf(w, id).then((v) => ({ resolution: 'keep', reason: 'Still needed.', expectedVersion: v }));
    expect((await resolve(id, f.id, 'dana', await body())).status).toBe(403);
    expect((await resolve(id, f.id, 'sam', await body())).status).toBe(403);
    expect((await w.call('workspace.resolveFlag', undefined, { params: { id, fid: f.id }, body: await body() })).status).toBe(401);
    expect((await resolve(id, 'NOPE', 'bea', await body())).status).toBe(404);
    expect((await resolve(id, f.id, 'bea', { resolution: 'keep', reason: 'Still needed.', expectedVersion: 1 })).status).toBe(409);
    ok(await resolve(id, f.id, 'bea', await body()));
    const twice = await resolve(id, f.id, 'ada', await body());
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('REQUIREMENT_UNMET');
  });

  it('two BAs resolving the same flag at once: exactly one succeeds', async () => {
    const id = await inReview();
    const f = await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'Inside an existing service.' });
    const v = await versionOf(w, id);
    const rs = await Promise.all((['bea', 'ana'] as const).map((who) => resolve(id, f.id, who, { resolution: 'keep', reason: `${who} decides.`, expectedVersion: v })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('assigning a request re-files its open flags under the assignee in the same write', async () => {
    const id = await inReview();
    await raiseMisrouteFlag(w.rt.deps, PEOPLE_WS['dana']!, id, 'security', { reason: 'x.' });
    ok(await w.call('workspace.assign', 'ana', { params: { id }, body: { oid: PEOPLE_WS['ana']!.oid, expectedVersion: await versionOf(w, id) } }));
    expect((await w.rt.deps.attention.list({ oid: PEOPLE_WS['ana']!.oid, roles: [] })).some((a) => a.kind === 'misrouteFlag')).toBe(true);
    expect((await w.rt.deps.attention.list({ oid: 'x', roles: ['ba'] })).some((a) => a.kind === 'misrouteFlag')).toBe(false);
    expect((await flagsOf(id))[0]).toMatchObject({ version: 2 });
  });
});
