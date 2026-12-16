// RA-9: a domain taken off while the IT domains review. The requester reads routing as last confirmed (D-24), so an admin's remove stays a
// draft until the routing is confirmed, and then leaves the requester's list (with any AI mark and quote) in that same write; a flag's
// "remove" publishes its own domain at once. An unconfirmed override never reaches the owner. Real routes, made-up data, no AI call.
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
const QUOTE = 'the clinic keeps its own appointment list';
const REASON = 'The AI read this wrongly; the request does not use that data.';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let id: string;
let owner: string;

const withTask = (def: Definition): Definition => ({
  ...def,
  aiTasks: [...def.aiTasks, { kind: 'routingAdds', roles: [], stages: ['triage', 'domainReview'], runAfter: ['submit', 'respondInfo'], maxItems: 2 } as unknown as Definition['aiTasks'][number]],
});
const load = async () => toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);
const ownerRouting = async (): Promise<{ domain: string; routed: boolean; addedByAi?: true; quotes?: string[]; reason: string }[]> => {
  const r = await call('submissions.get', owner, { params: { id } });
  expect(r.status).toBe(200);
  return r.body.view.routing;
};

beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
  const spec = frontDoorExample('E3');
  owner = spec.owner;
  id = (await rt.deps.submissionReader.listByUser(people[owner]!.oid, { limit: 100 })).items.find((i) => i.title === spec.title)!.id;
  const deps = { ...rt.deps, definitions: { ...rt.deps.definitions, getPublished: async (t: string, v?: number) => withTask((await rt.deps.definitions.getPublished(t, v))!) } as typeof rt.deps.definitions };
  const jobId = 'JOB-RA9';
  const job: AiJob = { id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() };
  await rt.deps.aiJobs.createJob(job);
  await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, Math.floor(Date.parse(rt.deps.clock.now()) / 1000), jobId);
  const ws = await load();
  const ai = { jobId, criterionId: 'data.nonPublicData', criterionText: 'The request uses nonpublic data.', evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }], inference: 'It holds its own list.', confidence: 'plain' as const };
  const r = await applyAiRoutingAdds(deps, SYSTEM_AI_ACTOR, id, { jobId, expectedVersion: ws.version, adds: [{ domains: ['data'], ai }] });
  expect(r.status).toBe('applied');
});

const ownerText = async (): Promise<string> => JSON.stringify((await call('submissions.get', owner, { params: { id } })).body);
const adminRemove = async (domain: string, reason: string) => call('workspace.routingDecide', 'ada-park', { params: { id, domain }, body: { kind: 'override', routed: false, reason, expectedVersion: (await load()).version } });
const adminConfirm = async () => call('workspace.routingConfirm', 'ada-park', { body: { expectedVersion: (await load()).version }, params: { id } });

describe('a domain taken off while the IT domains review', () => {
  it('sanity: before the remove the owner sees the AI-added domain with its mark and quote', async () => {
    expect((await ownerRouting()).find((r) => r.domain === 'data')).toMatchObject({ routed: true, addedByAi: true, quotes: [QUOTE] });
  });

  it('an admin\'s remove is a draft: the owner sees neither it nor its reason until routing is confirmed (D-24)', async () => {
    const r = await adminRemove('data', 'UNCONFIRMED-DRAFT-REASON');
    expect(r.status).toBe(200);
    expect((await ownerRouting()).find((x) => x.domain === 'data')).toMatchObject({ routed: true, addedByAi: true });
    expect(await ownerText()).not.toContain('UNCONFIRMED-DRAFT-REASON');
  });

  it('once the admin confirms routing, the removed AI-added domain leaves the owner\'s list with no mark or quote, its review closes, and the others are as they were', async () => {
    expect((await adminRemove('data', REASON)).status).toBe(200);
    const c = await adminConfirm();
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const rows = await ownerRouting();
    const row = rows.find((x) => x.domain === 'data');
    expect(row?.routed ?? false).toBe(false);
    expect(row).not.toHaveProperty('addedByAi');
    expect(row).not.toHaveProperty('quotes');
    expect(await ownerText()).not.toContain(QUOTE);
    expect(rows.find((x) => x.domain === 'security')?.routed).toBe(true);
    expect((await load()).domainReviews.find((r) => r.domain === 'data')).toHaveProperty('closedAt');
  });

  it('an unconfirmed override made before a flag\'s remove still does not reach the owner; the removal itself does', async () => {
    expect((await adminRemove('security', 'UNCONFIRMED-ADMIN-DRAFT')).status).toBe(200);
    const flag = await call('review.flag', 'reviewer-data', { params: { id, domain: 'data' }, body: { reason: 'Not a data request.' } });
    expect(flag.status).toBe(201);
    const fid = flag.body.id ?? flag.body.flag?.id;
    const r = await call('workspace.resolveFlag', 'bea-lin', { params: { id, fid }, body: { resolution: 'remove', reason: REASON, expectedFlagVersion: flag.body.version, expectedVersion: (await load()).version } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rows = await ownerRouting();
    const row = rows.find((x) => x.domain === 'data');
    expect(row?.routed ?? false).toBe(false);
    expect(row).not.toHaveProperty('addedByAi');
    expect(row).not.toHaveProperty('quotes');
    expect(rows.find((x) => x.domain === 'security')?.routed).toBe(true);
    expect(await ownerText()).not.toContain('UNCONFIRMED-ADMIN-DRAFT');
  });
});
