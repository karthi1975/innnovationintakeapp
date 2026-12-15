import type { AddressInfo } from 'node:net';
import type { LocalPathsDto } from '@intake/shared/api/localControls';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildTestDeps, type TestRuntime } from '../../../../test/helpers/deps.ts';
import { listDomainQueue } from '../../../usecases/review/index.ts';
import { getRoutingPreview, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import { NOT_CONFIRMED } from '../../../usecases/workspace/routingState.ts';
import { getSubmission, runTransition } from '../../../usecases/submissions/index.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { createLocalServer, listen } from '../../server.ts';
import { runSeed } from '../index.ts';
import { PATH_CATALOG } from '../paths/catalog.ts';
import { seedClockStart, SteppedClock } from '../steppedClock.ts';
import { DOMAIN_OF_TYPE, DOMAIN_REQUESTS, domainTypesScenario, MET_FACTS, type DomainRequestKey } from './domainTypes.ts';

const as = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!.auth });
const OWNERS = ['sam-ortiz', 'jamie-doe', 'noor-haddad'];
const TYPES = ['security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'];

let rt: TestRuntime;
const NOW = new Date().toISOString();

const everything = async () => (await Promise.all(OWNERS.map((id) => rt.deps.submissionReader.listByUser(personaOid(id), { limit: 200 })))).flatMap((p) => p.items);
const loadOf = async (key: DomainRequestKey) => {
  const spec = DOMAIN_REQUESTS[key];
  const found = (await rt.deps.submissionReader.listByUser(personaOid(spec.by), { limit: 200 })).items.find((i) => i.title === spec.title);
  if (!found) throw new Error(`no seeded request "${spec.title}"`);
  return (await rt.deps.submissionReader.load(found.id))!;
};

beforeAll(async () => {
  rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { clockStart: seedClockStart(NOW), sampleSetup: true });
}, 120_000);

describe('sample requests of the eight domain types', () => {
  it('every type has one request in triage with the analyst page answered, marked answered, and the rule met; routing is left to confirm (D-66)', async () => {
    for (const typeId of TYPES) {
      const key = `${typeId}Triage` as DomainRequestKey;
      const r = await loadOf(key);
      expect(r.typeId, key).toBe(typeId);
      expect(r.stage, key).toBe('triage');
      // The facts that meet the type's rule are answered; the page as a whole is marked answered (nothing is left as a private draft).
      for (const [q, v] of Object.entries(MET_FACTS[typeId]!)) expect(r.answers[q], `${key} ${q}`).toEqual(v);
      const workspace = await getWorkspaceView(rt.deps, as('bea-lin'), r.id);
      expect(workspace.pendingPublish, key).toEqual([]);
      expect(workspace.carried.filter((c) => c.status === 'suggested'), key).toEqual([]);
      expect(r.domainReviews, key).toEqual([]);
      // Nothing but "Confirm routing" is left: the send is refused only because routing is not confirmed yet.
      const view = await getSubmission(rt.deps, as('bea-lin'), r.id);
      const send = view.actions.find((a) => a.transitionId === 'sendToDomains');
      expect(send, key).toMatchObject({ allowed: false });
      expect(send!.reasons, key).toEqual([NOT_CONFIRMED]);
      expect((await getRoutingPreview(rt.deps, as('bea-lin'), r.id)).routedDomains, key).toContain(DOMAIN_OF_TYPE[typeId]);
    }
  });

  it('every type has one request routed to its own domain and waiting for that reviewer', async () => {
    for (const typeId of TYPES) {
      const key = `${typeId}Review` as DomainRequestKey;
      const r = await loadOf(key);
      expect(r.typeId, key).toBe(typeId);
      expect(r.stage, key).toBe('domainReview');
      expect(r.domainReviews.map((x) => x.domain), key).toEqual([DOMAIN_OF_TYPE[typeId]]);
      expect(r.domainReviews[0]!.status, key).toBe('awaiting');
    }
  });

  it('each reviewer sees the request in the queue of their domain', async () => {
    const reviewers: Record<string, string> = { security: 'reviewer-security', compliance: 'reviewer-compliance', legal: 'reviewer-legal', architecture: 'reviewer-architecture', edw: 'reviewer-data', applications: 'reviewer-applications-portfolio', ai: 'reviewer-ai', projectManagement: 'reviewer-project-management' };
    for (const typeId of TYPES) {
      const r = await loadOf(`${typeId}Review` as DomainRequestKey);
      const queue = await listDomainQueue(rt.deps, as(reviewers[typeId]!), typeId, DOMAIN_OF_TYPE[typeId]!, { status: 'awaiting' });
      expect(queue.items.map((i) => i.id), typeId).toContain(r.id);
    }
  });

  it('Legal: one waiting in governance with its sign-off, one decided', async () => {
    const gov = await loadOf('legalGovernance');
    expect(gov.stage).toBe('governance');
    expect(gov.domainReviews).toEqual([expect.objectContaining({ domain: 'legal', status: 'signedOff' })]);
    // D-66: the decision answers are saved and marked answered, so "Record decision" is open; the seed does not record it.
    expect(gov.answers).toMatchObject({ 'gov.body': 'dec', 'gov.decision': 'approved' });
    expect(gov.answers['gov.date']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const who of ['bea-lin', 'ada-park']) {
      expect((await getSubmission(rt.deps, as(who), gov.id)).actions.find((a) => a.transitionId === 'recordDecision'), who).toMatchObject({ allowed: true });
    }
    const decided = await loadOf('legalDecided');
    expect(decided.stage).toBe('decided');
    expect(decided.answers['gov.decision']).toBe('approved');
    expect(decided.domainReviews[0]!.status).toBe('signedOff');
  });

  it('Compliance: the page is answered, the rule is not met, sending is refused', async () => {
    const r = await loadOf('complianceNotMet');
    expect(r.stage).toBe('triage');
    expect(r.answers['fact.selfHosted']).toBe(false);
    await expect(runTransition(rt.deps, as('bea-lin'), r.id, { transitionId: 'sendToDomains', expectedVersion: r.version })).rejects.toMatchObject({ code: 'REQUIREMENT_UNMET' });
  });

  it('Security: the draft belongs to Jamie and is refused on send with exactly one unanswered required question', async () => {
    const r = await loadOf('securityDraft');
    expect(r.stage).toBe('draft');
    expect(DOMAIN_REQUESTS.securityDraft.by).toBe('jamie-doe');
    const def = (await rt.deps.definitions.getPublished('security'))!;
    const round1 = def.views.find((v) => v.id === 'round1')!;
    const unanswered = round1.questionIds.filter((qid) => def.questions.find((q) => q.id === qid)?.required && r.answers[qid] === undefined);
    expect(unanswered).toHaveLength(1);
    expect(unanswered[0]!.startsWith('irq.')).toBe(true);
    const view = await getSubmission(rt.deps, as('jamie-doe'), r.id);
    if (view.audience !== 'submitter') throw new Error('expected the submitter view');
    const submit = view.actions.find((a) => a.transitionId === 'submit');
    expect(submit).toMatchObject({ allowed: false });
    expect(submit!.reasons.length).toBeGreaterThan(0);
    await expect(runTransition(rt.deps, as('jamie-doe'), r.id, { transitionId: 'submit', expectedVersion: r.version })).rejects.toMatchObject({ code: 'REQUIREMENT_UNMET', message: 'Answer "IT Support for the Information System" to continue.' });
  });

  it('is made by the right people, never by Noor, with sponsors from the sample list, and every title is distinct', async () => {
    const specs = Object.values(DOMAIN_REQUESTS);
    expect(new Set(specs.map((s) => s.title)).size).toBe(specs.length);
    expect((await rt.deps.submissionReader.listByUser(personaOid('noor-haddad'), { limit: 10 })).items).toEqual([]);
    for (const spec of specs) expect(['sam-ortiz', 'jamie-doe']).toContain(spec.by);
    expect(specs.filter((s) => s.by === 'sam-ortiz').length).toBeGreaterThan(5);
    expect(specs.filter((s) => s.by === 'jamie-doe').length).toBeGreaterThan(5);
    for (const key of Object.keys(DOMAIN_REQUESTS) as DomainRequestKey[]) {
      const sponsor = (await loadOf(key)).answers['strat.sponsor'] as { sponsorId?: string } | undefined;
      expect(sponsor?.sponsorId, key).toMatch(/^sample-sponsor-/);
    }
  });

  it('running the scenario twice creates nothing new', async () => {
    const before = (await everything()).length;
    await domainTypesScenario.run({ deps: rt.deps, clock: new SteppedClock(), personas: PERSONAS });
    expect((await everything()).length).toBe(before);
  });
});

describe('the paths for the domain types', () => {
  it('every new path resolves to an existing request and a link its person can open', async () => {
    const server = createLocalServer({ deps: rt.deps, port: 0 });
    await listen(server, 0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const body = (await (await fetch(`${base}/api/local/paths`, { headers: { 'X-Local-Persona': 'sam-ortiz' } })).json()) as LocalPathsDto;
      const newSpecs = PATH_CATALOG.filter((p) => Number(p.id.slice(1)) > 41);
      expect(newSpecs.length).toBeGreaterThanOrEqual(8);
      expect(newSpecs[0]!.id).toBe('P42');
      expect(body.items).toHaveLength(PATH_CATALOG.length);
      for (const spec of newSpecs) {
        const item = body.items.find((i) => i.id === spec.id);
        expect(item, spec.id).toBeDefined();
        expect(item!.persona.id).toBe(spec.persona);
        if (spec.request) {
          expect(item!.requestTitle, spec.id).toBe(spec.request.title);
          const requestId = /^\/submissions\/([^/]+)/.exec(item!.link)?.[1];
          expect(requestId, spec.id).toBeDefined();
          const loaded = await rt.deps.submissionReader.load(requestId!);
          expect(loaded?.title ?? (await getTitle(requestId!)), spec.id).toBe(spec.request.title);
        }
        const request = /^\/submissions\/([^/]+)/.exec(item!.link)?.[1];
        const opened = await fetch(`${base}${request ? `/api/submissions/${request}` : '/api/me'}`, { headers: { 'X-Local-Persona': item!.persona.id } });
        expect(opened.status, `${spec.id} ${spec.title}`).toBe(200);
      }
      expect(body.items.find((i) => i.id === 'P48')).toMatchObject({ persona: { id: 'reviewer-security' }, link: '/domains?type=security' });
      expect(body.items.find((i) => i.id === 'P49')).toMatchObject({ persona: { id: 'reviewer-data' } });
      expect(body.items.find((i) => i.id === 'P42')!.link).toMatch(/\/workspace$/);
      expect(body.items.find((i) => i.id === 'P45')!.link).toMatch(/\/governance$/);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

async function getTitle(id: string): Promise<string | undefined> {
  const r = await rt.deps.submissionReader.load(id);
  return (r?.answers['basics.title'] as string | undefined) ?? r?.title;
}
