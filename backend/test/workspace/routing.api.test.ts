import { beforeEach, describe, expect, it } from 'vitest';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { computeRouting } from '@intake/shared/engine/routing/index';
import { baAnswers, inAssessment, makeWorld, ok, readyForDomains, submitRequest, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

const preview = async (id: string, who = 'bea') => ok(await w.call('workspace.routingPreview', who, { params: { id } })).body;
const decide = (id: string, domain: string, body: Record<string, unknown>, who = 'bea') => w.call('workspace.routingDecide', who, { params: { id, domain }, body });
const oracle = async (id: string) => {
  const ws = (await w.rt.deps.submissionReader.load(id))!;
  return computeRouting(w.def, {
    answers: effectiveAnswers(w.def, ws.answers),
    ...(ws.extra['manualDecisions'] ? { manualDecisions: ws.extra['manualDecisions'] as never } : {}),
    ...(ws.extra['overrides'] ? { overrides: ws.extra['overrides'] as never } : {}),
  });
};

describe('routing preview', () => {
  it('returns, per domain, routed or not and the deciding facts in plain language, exactly as computeRouting says', async () => {
    const id = await inAssessment(w, { facts: { 'fact.existingServiceScope': false, 'fact.hasAgreement': true, 'fact.usesAI': true } });
    const p = await preview(id);
    const o = await oracle(id);
    expect(p.rows).toHaveLength(9);
    expect(p.rows.map((r: { domain: string }) => r.domain)).toEqual(o.results.map((r) => r.domain));
    for (const [i, r] of p.rows.entries()) {
      const e = o.results[i]!;
      expect(r).toMatchObject({
        domain: e.domain,
        label: e.domainLabel,
        mode: e.mode,
        pass: e.pass,
        computed: e.computed,
        computedReason: e.reason,
        routed: e.final,
        reason: e.finalReason,
        missingFacts: e.missingFacts,
        factLabels: e.factLabels,
      });
    }
    expect(p.routedDomains).toEqual(o.routedDomains);
    expect(p.facts).toEqual(o.facts);
    expect(p.determined).toBe(o.routingDetermined);
    expect(p.pending.map((x: { domain: string }) => x.domain)).toEqual(o.pendingDomains);
    // Reasons are in words and cite the question.
    const security = p.rows.find((r: { domain: string }) => r.domain === 'security');
    expect(security).toMatchObject({ routed: true });
    expect(security.reason).toContain('Is this work within the scope of an existing service?');
    expect(p.version).toBe(await versionOf(w, id));
  });

  it('Innovation is never computed: it shows the four facts and "rule not yet confirmed" until the BA decides by hand (D-14)', async () => {
    const id = await inAssessment(w);
    const p = await preview(id);
    const innovation = p.rows.find((r: { domain: string }) => r.domain === 'innovation');
    expect(innovation).toMatchObject({ mode: 'manual', computed: 'awaitingDecision', routed: null });
    expect(innovation.notice).toMatch(/not yet confirmed/);
    expect(innovation.factLabels).toHaveLength(4);
    expect(p.determined).toBe(false);
    expect(p.pending.map((x: { domain: string }) => x.domain)).toContain('innovation');
  });

  it('Project Management second pass: over 80 hours routes it; 80 hours with two other domains routes it (all eight others count); 80 hours with one does not', async () => {
    const over = await inAssessment(w, { facts: { 'fact.estimatedHours': 81, 'fact.existingServiceScope': true } });
    expect((await preview(over)).rows.find((r: { domain: string }) => r.domain === 'projectManagement')).toMatchObject({ routed: true, computed: 'routed' });

    const two = await inAssessment(w, { facts: { 'fact.estimatedHours': 80, 'fact.existingServiceScope': false, 'fact.usesAI': true } });
    const pTwo = await preview(two);
    expect(pTwo.facts['routing.otherDomainsRouted']).toBe(2);
    expect(pTwo.rows.find((r: { domain: string }) => r.domain === 'projectManagement')).toMatchObject({ routed: true });

    const one = await inAssessment(w, { facts: { 'fact.estimatedHours': 80, 'fact.existingServiceScope': false, 'fact.usesAI': false } });
    // With Innovation undecided the count is not known yet, so Project Management waits instead of guessing.
    const waiting = (await preview(one)).rows.find((r: { domain: string }) => r.domain === 'projectManagement');
    expect(waiting).toMatchObject({ computed: 'undetermined', routed: null });
    ok(await decide(one, 'innovation', { kind: 'manual', routed: false, reason: 'Not a product.', expectedVersion: await versionOf(w, one) }));
    expect((await preview(one)).rows.find((r: { domain: string }) => r.domain === 'projectManagement')).toMatchObject({ routed: false, computed: 'notRouted' });
    for (const id of [over, two, one]) {
      const o = await oracle(id);
      expect((await preview(id)).rows.map((r: { routed: boolean | null }) => r.routed)).toEqual(o.results.map((r) => r.final));
    }
  });

  it('a manual Innovation "route" decision counts toward Project Management\'s two-other-domains rule', async () => {
    const id = await inAssessment(w, { facts: { 'fact.estimatedHours': 10, 'fact.existingServiceScope': false } });
    ok(await decide(id, 'innovation', { kind: 'manual', routed: true, reason: 'New product idea.', expectedVersion: await versionOf(w, id) }));
    const p = await preview(id);
    expect(p.facts['routing.otherDomainsRouted']).toBe(2);
    expect(p.rows.find((r: { domain: string }) => r.domain === 'projectManagement')).toMatchObject({ routed: true });
  });

  it('is staff only: 401, 403 for submitters (owner too) and reviewers; admin may', async () => {
    const id = await inAssessment(w);
    expect((await w.call('workspace.routingPreview', undefined, { params: { id } })).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana']) expect((await w.call('workspace.routingPreview', who, { params: { id } })).status).toBe(403);
    expect((await w.call('workspace.routingPreview', 'ada', { params: { id } })).status).toBe(200);
    expect((await w.call('workspace.routingPreview', 'bea', { params: { id: 'NOPE' } })).status).toBe(404);
  });
});

describe('override and manual decision (D-14, D-4)', () => {
  it('an override replaces a computed result, keeps the rule\'s own result beside it, and needs a reason', async () => {
    const id = await inAssessment(w, { facts: { 'fact.existingServiceScope': false } });
    const body = { kind: 'override', routed: false, reason: 'Covered by an existing security review.', expectedVersion: await versionOf(w, id) };
    const noReason = await decide(id, 'security', { ...body, reason: '  ' });
    expect(noReason.status).toBe(409);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
    const r = ok(await decide(id, 'security', body));
    const row = r.body.routing.rows.find((x: { domain: string }) => x.domain === 'security');
    expect(row).toMatchObject({ computed: 'routed', routed: false, override: { routed: false, reason: 'Covered by an existing security review.', by: 'Bea Lin' } });
    expect(row.reason).toContain('Covered by an existing security review.');
    expect(r.body.version).toBe(await versionOf(w, id));
    const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'routingOverride');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ domain: 'security', reason: 'Covered by an existing security review.', visibility: 'staff' });
  });

  it('kind must match the domain: overrides are for computed domains, decisions for manual ones', async () => {
    const id = await inAssessment(w);
    const v = await versionOf(w, id);
    const a = await decide(id, 'innovation', { kind: 'override', routed: true, reason: 'x', expectedVersion: v });
    expect(a.status).toBe(400);
    expect(a.body.error.fieldErrors).toHaveProperty('kind');
    const b = await decide(id, 'security', { kind: 'manual', routed: true, reason: 'x', expectedVersion: v });
    expect(b.status).toBe(400);
    const c = await decide(id, 'nope', { kind: 'override', routed: true, reason: 'x', expectedVersion: v });
    expect(c.status).toBe(404);
  });

  it('a BA can change routing only in assessment; an admin in any stage; both need a reason', async () => {
    const { id, version } = await submitRequest(w, 'sam');
    const early = await decide(id, 'security', { kind: 'override', routed: true, reason: 'Because.', expectedVersion: version });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('WRONG_STAGE');
    expect((await decide(id, 'security', { kind: 'override', routed: true, reason: 'Because.', expectedVersion: version }, 'ada')).status).toBe(200);
  });

  it('removing an override restores the rule\'s result; it needs a reason too, and the change is logged', async () => {
    const id = await inAssessment(w, { facts: { 'fact.existingServiceScope': false } });
    ok(await decide(id, 'security', { kind: 'override', routed: false, reason: 'Covered.', expectedVersion: await versionOf(w, id) }));
    const blank = await w.call('workspace.routingClear', 'bea', { params: { id, domain: 'security' }, body: { kind: 'override', reason: '', expectedVersion: await versionOf(w, id) } });
    expect(blank.status).toBe(409);
    const r = ok(await w.call('workspace.routingClear', 'bea', { params: { id, domain: 'security' }, body: { kind: 'override', reason: 'On reflection, review it.', expectedVersion: await versionOf(w, id) } }));
    expect(r.body.routing.rows.find((x: { domain: string }) => x.domain === 'security')).toMatchObject({ routed: true });
    expect(r.body.routing.rows.find((x: { domain: string }) => x.domain === 'security').override).toBeUndefined();
    expect((await w.rt.deps.submissionReader.history(id, { staff: true })).items.map((e) => e.action)).toContain('routingOverrideRemoved');
    const none = await w.call('workspace.routingClear', 'bea', { params: { id, domain: 'security' }, body: { kind: 'override', reason: 'again', expectedVersion: await versionOf(w, id) } });
    expect(none.status).toBe(409);
  });

  it('a stale version is 409; submitters and reviewers are 403; nothing is written on refusal', async () => {
    const id = await inAssessment(w);
    const body = { kind: 'override', routed: false, reason: 'r', expectedVersion: 1 };
    expect((await decide(id, 'security', body)).status).toBe(409);
    const v = await versionOf(w, id);
    expect((await decide(id, 'security', { ...body, expectedVersion: v }, 'sam')).status).toBe(403);
    expect((await decide(id, 'security', { ...body, expectedVersion: v }, 'dana')).status).toBe(403);
    expect((await w.call('workspace.routingDecide', undefined, { params: { id, domain: 'security' }, body })).status).toBe(401);
    expect(await versionOf(w, id)).toBe(v);
  });

  it('BA overrides stay private to staff until routing is confirmed (D-24): the submitter sees only the rule\'s result', async () => {
    const id = await inAssessment(w, { facts: { 'fact.existingServiceScope': false } });
    ok(await decide(id, 'security', { kind: 'override', routed: false, reason: 'A private draft decision.', expectedVersion: await versionOf(w, id) }));
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(JSON.stringify(view)).not.toContain('A private draft decision.');
    expect(view.routing.find((r: { domain: string }) => r.domain === 'security')).toMatchObject({ routed: true });
  });
});

describe('confirm routing', () => {
  it('refuses while a domain is undecided ("Innovation: decision needed") and writes nothing', async () => {
    const id = await inAssessment(w);
    const v = await versionOf(w, id);
    const r = await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: v } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(r.body.error.blockedBy.join(' ')).toMatch(/Innovation/);
    expect(await versionOf(w, id)).toBe(v);
  });

  it('records the result with the answers hash and publishes it, reasons included, to the submitter (D-24)', async () => {
    const id = await inAssessment(w, { facts: { 'fact.existingServiceScope': false } });
    ok(await decide(id, 'innovation', { kind: 'manual', routed: true, reason: 'A new product idea for the health system.', expectedVersion: await versionOf(w, id) }));
    ok(await decide(id, 'security', { kind: 'override', routed: false, reason: 'Already reviewed last quarter.', expectedVersion: await versionOf(w, id) }));
    const r = ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    expect(r.body.routing.confirmation).toMatchObject({ state: 'confirmed', by: 'Bea Lin', reasons: [] });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.extra['routingConfirmation']).toMatchObject({ answersHash: expect.stringMatching(/^[0-9a-f]{64}$/), by: { name: 'Bea Lin' } });
    const o = await oracle(id);
    expect((stored.extra['routing'] as { results: unknown[] }).results).toEqual(JSON.parse(JSON.stringify(o.results)));
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    const security = view.routing.find((x: { domain: string }) => x.domain === 'security');
    expect(security).toMatchObject({ routed: false });
    expect(security.reason).toContain('Already reviewed last quarter.');
    expect(view.routing.find((x: { domain: string }) => x.domain === 'innovation')).toMatchObject({ routed: true });
    expect((await w.rt.deps.submissionReader.history(id, { staff: true })).items.map((e) => e.action)).toContain('routingConfirmed');
  });

  it('is staff only and BA only in assessment', async () => {
    const id = await inAssessment(w);
    const body = { expectedVersion: await versionOf(w, id) };
    expect((await w.call('workspace.routingConfirm', undefined, { params: { id }, body })).status).toBe(401);
    for (const who of ['sam', 'dana']) expect((await w.call('workspace.routingConfirm', who, { params: { id }, body })).status).toBe(403);
    const { id: early, version } = await submitRequest(w, 'jamie');
    const r = await w.call('workspace.routingConfirm', 'bea', { params: { id: early }, body: { expectedVersion: version } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRONG_STAGE');
  });
});

describe('stale routing blocks opening domain review', () => {
  it('a confirmed routing goes stale when an answer the rules read changes, when an override changes, and shows why; re-confirming fixes it', async () => {
    const id = await readyForDomains(w);
    expect((await preview(id)).confirmation.state).toBe('confirmed');
    // An answer the routing rules read.
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { 'fact.usesAI': true }, commit: true, expectedVersion: await versionOf(w, id) } }));
    const p = await preview(id);
    expect(p.confirmation.state).toBe('stale');
    expect(p.confirmation.reasons.join(' ')).toMatch(/changed since routing was confirmed/);
    ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    expect((await preview(id)).confirmation.state).toBe('confirmed');
    // A decision.
    ok(await decide(id, 'security', { kind: 'override', routed: false, reason: 'Review it anyway.', expectedVersion: await versionOf(w, id) }));
    expect((await preview(id)).confirmation.state).toBe('stale');
  });

  it('an answer routing does not read leaves it confirmed', async () => {
    const id = await readyForDomains(w);
    const probe = w.def.views.find((v) => v.id === 'round3')!.questionIds.find((x) => w.def.questions.find((q) => q.id === x)?.type === 'longText')!;
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round3', answers: { [probe]: 'A refinement that changes no routing input.' }, commit: true, expectedVersion: await versionOf(w, id) } }));
    expect((await preview(id)).confirmation.state).toBe('confirmed');
  });

  it('"send to domain review" is refused while stale (409, reasons say to confirm again) and allowed again once re-confirmed', async () => {
    const id = await readyForDomains(w);
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { 'fact.hasAgreement': true }, commit: true, expectedVersion: await versionOf(w, id) } }));
    const blocked = await transition(w, id, 'bea', 'sendToDomains');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(blocked.body.error.blockedBy.join(' ')).toMatch(/Confirm routing again/);
    const action = ok(await w.call('submissions.get', 'bea', { params: { id } })).body.actions.find((a: { transitionId: string }) => a.transitionId === 'sendToDomains');
    expect(action).toMatchObject({ allowed: false, code: 'REQUIREMENT_UNMET' });
    expect(action.reasons.join(' ')).toMatch(/Confirm routing again/);
    expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('assessment');
    ok(await w.call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    expect((await transition(w, id, 'bea', 'sendToDomains')).status).toBe(200);
  });

  it('never confirmed is also blocked; Innovation undecided still reports the engine\'s own reason', async () => {
    const id = await inAssessment(w);
    await baAnswers(w, id, 'round3', 'bea', {}, ['risk.aiReliance']);
    const undecided = await transition(w, id, 'bea', 'sendToDomains');
    expect(undecided.status).toBe(409);
    expect(undecided.body.error.blockedBy.join(' ')).toMatch(/Innovation/);
  });

  it('sending a confirmed routing opens one review per routed domain, in the domain queue', async () => {
    const id = await readyForDomains(w, { facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10 } });
    const sent = ok(await transition(w, id, 'bea', 'sendToDomains'));
    expect(sent.body).toMatchObject({ fromStage: 'assessment', toStage: 'domainReview' });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    const routed = (await preview(id)).routedDomains as string[];
    expect(routed.length).toBeGreaterThanOrEqual(2);
    expect(stored.domainReviews.map((r) => r.domain).sort()).toEqual([...routed].sort());
    for (const d of routed) {
      const q = await w.rt.deps.submissionReader.listByDomain('innovation', d, 'awaiting');
      expect(q.items.map((i) => i.id)).toContain(id);
    }
  });
});
