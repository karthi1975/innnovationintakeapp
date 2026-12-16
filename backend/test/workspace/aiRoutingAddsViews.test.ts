// ARCH ai-routing-adds RA-8: what each person receives about an AI-added domain (D-81, ADR-RA16).
// Through the real routes with a sentinel: the AI sentence and the criterion text are unique strings, so a leak anywhere is found.
// Made-up data only. The AI is never called.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import type { AiJob } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { applyAiRoutingAdds, SYSTEM_AI_ACTOR } from '../../src/usecases/workspace/aiRoutingAdds.ts';
import { toWorkflowSubmission } from '../../src/usecases/submissions/workflowSubmission.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const SENTENCE = 'SENTINEL-SENTENCE-7f3a only staff may read this AI sentence.';
const CRITERION = 'SENTINEL-CRITERION-9c1d the request uses nonpublic data.';
const SHORT = 'SENTINEL-SHORT-4b2e nonpublic data is used.';
const CRITERION_ID = 'data.nonPublicData';
const QUOTE = 'the clinic keeps its own appointment list';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let id: string;
let owner: string;

const withTask = (def: Definition): Definition => ({
  ...def,
  aiTasks: [...def.aiTasks, { kind: 'routingAdds', roles: [], stages: ['triage', 'domainReview'], runAfter: ['submit', 'respondInfo'], maxItems: 2 } as unknown as Definition['aiTasks'][number]],
});

beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
  const spec = frontDoorExample('E3');
  owner = spec.owner;
  const mine = (await rt.deps.submissionReader.listByUser(people[owner]!.oid, { limit: 100 })).items;
  id = mine.find((i) => i.title === spec.title)!.id;
  const deps = { ...rt.deps, definitions: { ...rt.deps.definitions, getPublished: async (t: string, v?: number) => withTask((await rt.deps.definitions.getPublished(t, v))!) } as typeof rt.deps.definitions };
  const jobId = 'JOB-RA8';
  const job: AiJob = { id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() };
  await rt.deps.aiJobs.createJob(job);
  const now = Math.floor(Date.parse(rt.deps.clock.now()) / 1000);
  await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, now, jobId);
  const ws = toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);
  const ai = { jobId, criterionId: CRITERION_ID, criterionText: CRITERION, criterionShort: SHORT, evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }], inference: SENTENCE, confidence: 'plain' as const, prerequisiteBy: 'evidence' as const };
  const r = await applyAiRoutingAdds(deps, SYSTEM_AI_ACTOR, id, { jobId, expectedVersion: ws.version, adds: [{ domains: ['data'], ai }] });
  expect(r.status).toBe('applied');
  await rt.deps.submissionWriter.appendEvent(id, {
    id: 'EV-RA8-CHECK',
    submissionId: id,
    typeId: ws.typeId,
    at: rt.deps.clock.now(),
    actor: { ...SYSTEM_AI_ACTOR },
    action: 'routing.aiChecked',
    visibility: 'staff',
    detail: { jobId, outcome: 'added', added: 1, addedDomains: ['data'], promptVersion: 'v1' },
  });
});

const ok = async (route: string, who: string, opts: Parameters<typeof call>[2] = {}) => {
  const r = await call(route, who, opts);
  expect(r.status, `${route} as ${who}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
};
const FORBIDDEN_TEXT = [SENTENCE, CRITERION, SHORT, CRITERION_ID, 'SENTINEL', 'confidence', 'aiRoutingBlocked', 'criterionId', 'criterionText', 'prerequisiteBy', 'inference', 'jobId', 'aiRoutingCheck', 'routing.aiChecked'];

describe('RA-8: the requester', () => {
  it('every reachable response holds the domain and the quote, and none of the staff-only parts', async () => {
    const ref = (await load()).reference!;
    const routes: [string, { params?: Record<string, string>; query?: Record<string, string> }][] = [
      ['submissions.get', { params: { id } }],
      ['submissions.byReference', { params: { ref } }],
      ['submissions.history', { params: { id } }],
      ['submissions.listMine', {}],
      ['me.get', {}],
      ['doors.get', { params: { id } }],
      ['ai.listSuggestions', { params: { id } }],
      ['attachments.list', { params: { id } }],
    ];
    for (const [route, opts] of routes) {
      const r = await call(route, owner, opts);
      const text = JSON.stringify(r.body);
      for (const bad of FORBIDDEN_TEXT) expect(text, `${route} leaks ${bad}`).not.toContain(bad);
    }
    // Staff-only routes answer the owner 403 (unchanged).
    for (const [route, opts] of [['workspace.view', { params: { id } }], ['workspace.routingPreview', { params: { id } }], ['review.get', { params: { id, domain: 'data' } }]] as const) {
      const r = await call(route, owner, opts);
      expect(r.status, route).toBe(403);
      const text = JSON.stringify(r.body);
      for (const bad of FORBIDDEN_TEXT) expect(text, `${route} leaks ${bad}`).not.toContain(bad);
    }
  });

  it('the view says the domain was added by AI and holds the quotes word for word; the reason is the fixed text', async () => {
    const body = await ok('submissions.get', owner, { params: { id } });
    const row = body.view.routing.find((x: { domain: string }) => x.domain === 'data');
    expect(row).toEqual({ domain: 'data', label: expect.any(String), routed: true, reason: 'Added automatically by AI.', addedByAi: true, quotes: [QUOTE] });
    const others = body.view.routing.filter((x: { domain: string }) => x.domain !== 'data');
    for (const o of others) expect(o).not.toHaveProperty('addedByAi');
    expect(body.view.routing.find((x: { domain: string }) => x.domain === 'security')).not.toHaveProperty('quotes');
  });

  it('by reference names the request only (no routing at all)', async () => {
    const ref = (await load()).reference!;
    const body = await ok('submissions.byReference', owner, { params: { ref } });
    expect(body).toEqual({ id, reference: ref, title: expect.any(String), typeId: expect.any(String), stage: expect.any(Object) });
  });

  it('the history shows the label and names the domain, with no detail', async () => {
    const body = await ok('submissions.history', owner, { params: { id } });
    const entry = body.items.filter((e: { action: string }) => e.action === 'routing.aiAdded');
    expect(entry).toHaveLength(1);
    expect(entry[0]).toMatchObject({ label: 'IT domain added automatically by AI: Data', domain: 'data' });
    expect(entry[0]).not.toHaveProperty('detail');
    expect(body.items.some((e: { action: string }) => e.action === 'routing.aiChecked')).toBe(false);
  });
});

describe('RA-8: staff', () => {
  it('the coordinator and the admin get the mark, the three-part reason, the confidence and the check status', async () => {
    for (const who of ['bea-lin', 'ada-park']) {
      const view = await ok('workspace.view', who, { params: { id } });
      const row = view.routing.rows.find((x: { domain: string }) => x.domain === 'data');
      expect(row.override).toMatchObject({
        routed: true,
        source: 'ai',
        ai: { criterionId: CRITERION_ID, criterionShort: SHORT, inference: SENTENCE, confidence: 'plain', prerequisiteBy: 'evidence', evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }] },
      });
      expect(view.aiRoutingCheck).toMatchObject({ state: 'added', added: [{ domain: 'data', label: expect.any(String) }], at: expect.any(String) });
      // The long criterion text is for the model: the screens read the short form only (D6).
      expect(JSON.stringify(view)).not.toContain('SENTINEL-CRITERION');
      expect(row.override.ai).not.toHaveProperty('criterionText');
      const preview = await ok('workspace.routingPreview', who, { params: { id } });
      expect(JSON.stringify(preview)).not.toContain('SENTINEL-CRITERION');
      expect(preview.rows.find((x: { domain: string }) => x.domain === 'data').override.ai.inference).toBe(SENTENCE);
    }
  });

  it('the status is the newest check and is absent when there is none', async () => {
    const ws = await load();
    await rt.deps.submissionWriter.appendEvent(id, {
      id: 'EV-RA8-CHECK-2',
      submissionId: id,
      typeId: ws.typeId,
      at: new Date(Date.parse(rt.deps.clock.now()) + 1000).toISOString(),
      actor: { ...SYSTEM_AI_ACTOR },
      action: 'routing.aiChecked',
      visibility: 'staff',
      detail: { jobId: 'JOB-2', outcome: 'failed', added: 0, errorCode: 'x' },
    });
    const view = await ok('workspace.view', 'bea-lin', { params: { id } });
    expect(view.aiRoutingCheck).toMatchObject({ state: 'failed', added: [] });
  });

  it('the reviewer of the added domain gets the mark and the three-part reason for their own domain, and no check status', async () => {
    const d = await ok('review.get', 'reviewer-data', { params: { id, domain: 'data' } });
    expect(d.routedKind).toBe('addedByAi');
    expect(JSON.stringify(d)).not.toContain('SENTINEL-CRITERION');
    expect(d.aiAdded).toEqual({ criterionShort: SHORT, inference: SENTENCE, confidence: 'plain', evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }] });
    const text = JSON.stringify(d);
    expect(text).not.toContain('aiRoutingCheck');
    expect(text).not.toContain('aiRoutingBlocked');
    // The other routed domains' reviews carry no AI mark.
    const sec = await ok('review.get', 'reviewer-security', { params: { id, domain: 'security' } });
    expect(sec).not.toHaveProperty('aiAdded');
    expect(sec.routedKind).not.toBe('addedByAi');
    expect(sec.peers.find((p: { domain: string }) => p.domain === 'data')).toMatchObject({ addedByAi: true });
    expect(JSON.stringify(sec)).not.toContain('SENTINEL');
  });

  it('a reviewer of another domain who is not routed, and another requester, get what they got before', async () => {
    expect((await call('review.get', 'reviewer-compliance', { params: { id, domain: 'compliance' } })).status).toBe(403);
    const other = await call('submissions.get', 'noor-haddad', { params: { id } });
    expect(other.status).toBe(403);
    expect(JSON.stringify(other.body)).not.toContain('SENTINEL');
    expect((await call('submissions.get', undefined, { params: { id } })).status).toBe(401);
    expect((await call('submissions.history', 'noor-haddad', { params: { id } })).status).toBe(403);
    expect((await call('workspace.view', 'reviewer-security', { params: { id } })).status).toBe(403);
  });
});

const load = async () => toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);

describe('D2: the coordinator\'s status line describes the request now, not only the newest check', () => {
  const later = async (outcome: 'none' | 'failed' | 'added', extra: Record<string, unknown> = {}) => {
    const ws = await load();
    await rt.deps.submissionWriter.appendEvent(id, {
      id: `EV-RA8-LINE-${outcome}`,
      submissionId: id,
      typeId: ws.typeId,
      at: new Date(Date.parse(rt.deps.clock.now()) + 5000).toISOString(),
      actor: { ...SYSTEM_AI_ACTOR },
      action: 'routing.aiChecked',
      visibility: 'staff',
      detail: { jobId: 'JOB-L', outcome, added: 0, ...extra },
    });
    return (await ok('workspace.view', 'bea-lin', { params: { id } })).aiRoutingCheck;
  };

  it('says what AI added right after the check that added it', async () => {
    const view = await ok('workspace.view', 'bea-lin', { params: { id } });
    expect(view.aiRoutingCheck.line).toBe('AI added Data after reading the request.');
    expect(view.aiRoutingCheck.routedByAi).toEqual([{ domain: 'data', label: 'Data' }]);
  });

  it('a later check that adds nothing does not erase an earlier add that is still routed', async () => {
    const check = await later('none', { reason: 'noAdds' });
    expect(check).toMatchObject({ state: 'none', line: 'AI added Data after reading the request.' });
  });

  it('a later check that failed says both in one short sentence', async () => {
    const check = await later('failed', { errorCode: 'x' });
    expect(check.line).toBe('AI added Data after reading the request; the latest check could not finish.');
  });

  it('names several domains in words', async () => {
    const ws = await load();
    const jobId = 'JOB-RA8-2';
    await rt.deps.aiJobs.releaseLock(id, 'routingAdds', undefined, 'JOB-RA8');
    await rt.deps.aiJobs.createJob({ id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
    await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, Math.floor(Date.parse(rt.deps.clock.now()) / 1000), jobId);
    const deps = { ...rt.deps, definitions: { ...rt.deps.definitions, getPublished: async (t: string, v?: number) => withTask((await rt.deps.definitions.getPublished(t, v))!) } as typeof rt.deps.definitions };
    const ai = { jobId, criterionId: 'legal.agreement', criterionText: 'x', evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }], inference: 's', confidence: 'plain' as const };
    const r = await applyAiRoutingAdds(deps, SYSTEM_AI_ACTOR, id, { jobId, expectedVersion: ws.version, adds: [{ domains: ['legal'], ai }] });
    expect(r.status).toBe('applied');
    expect((await later('none')).line).toBe('AI added Legal and Data after reading the request.');
  });

  it('when every domain AI added was taken off, nothing is routed by AI and the words of the newest check stand', async () => {
    const flag = await call('review.flag', 'reviewer-data', { params: { id, domain: 'data' }, body: { reason: 'Not data.' } });
    const ws = await load();
    const res = await call('workspace.resolveFlag', 'bea-lin', { params: { id, fid: flag.body.id ?? flag.body.flag?.id }, body: { resolution: 'remove', reason: 'Agreed.', expectedFlagVersion: flag.body.version, expectedVersion: ws.version } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await later('none')).line).toBe('AI read the request and added no IT domain.');
  });
});
