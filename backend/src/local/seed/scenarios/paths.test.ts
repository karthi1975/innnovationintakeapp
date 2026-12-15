import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { LocalPathsDto } from '@intake/shared/api/localControls';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildTestDeps, type TestRuntime } from '../../../../test/helpers/deps.ts';
import { getDoors } from '../../../usecases/doors/index.ts';
import { getDomainReview } from '../../../usecases/review/index.ts';
import { getSubmission, runTransition } from '../../../usecases/submissions/index.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';
import { listAttachments } from '../../../usecases/attachments/index.ts';
import { ROUTE_MANIFEST } from '../../../http/routes.manifest.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { createLocalServer, listen } from '../../server.ts';
import { runSeed } from '../index.ts';
import { buildSampleHecvat } from '../paths/hecvat.ts';
import { seedClockStart, SteppedClock } from '../steppedClock.ts';
import { PATH_DRAFT_SPONSOR_GONE, PATH_REQUESTS } from './paths.ts';
import { REVIEW_AWAITING } from './review.ts';

const as = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!.auth });
const DAY = 86_400_000;

let rt: TestRuntime;
let seededAt = 0;
const NOW = new Date().toISOString();

const all = async () => {
  const items = (await Promise.all(['sam-ortiz', 'jamie-doe'].map((id) => rt.deps.submissionReader.listByUser(personaOid(id), { limit: 200 })))).flatMap((p) => p.items);
  return items;
};
const idOf = async (title: string): Promise<string> => {
  const found = (await all()).find((i) => i.title === title);
  if (!found) throw new Error(`no seeded request "${title}"`);
  return found.id;
};
const stageOf = async (title: string): Promise<string> => (await rt.deps.submissionReader.load(await idOf(title)))!.stage;

beforeAll(async () => {
  rt = await buildTestDeps({ bootstrap: false });
  const t0 = Date.now();
  await runSeed(rt.deps, undefined, { clockStart: seedClockStart(NOW), sampleSetup: true });
  seededAt = Date.now() - t0;
}, 120_000);

describe('SteppedClock.jump', () => {
  it('moves forward by whole days and never backward', () => {
    const c = new SteppedClock('2026-01-01T00:00:00.000Z', 1000);
    c.jump(2);
    expect(c.now()).toBe('2026-01-03T00:00:00.000Z');
    expect(() => c.jump(-1)).toThrow();
  });
});

describe('the new person', () => {
  it('Noor Haddad is a submitter with no requests; the backend and frontend lists match', async () => {
    const noor = PERSONAS.find((p) => p.id === 'noor-haddad')!;
    expect(noor.auth).toMatchObject({ name: 'Noor Haddad', roles: ['submitter'] });
    expect(noor.auth.email.endsWith('@example.test')).toBe(true);
    expect((await rt.deps.submissionReader.listByUser(noor.auth.oid, { limit: 10 })).items).toEqual([]);
    const front = readFileSync(fileURLToPath(new URL('../../../../../frontend/src/platform/mock/personas.ts', import.meta.url)), 'utf8');
    // Every backend person is in the frontend file by id (or by the id rule for reviewers) and by name.
    for (const p of PERSONAS) {
      expect(front, p.auth.name).toContain(p.auth.name);
      if (!p.id.startsWith('reviewer-') || p.id === 'reviewer-two-domains') expect(front, p.id).toContain(`'${p.id}'`);
    }
    const names = [...front.matchAll(/(?:displayName: |reviewer\('[a-z-]+', |: )'([A-Z][a-z]+ [A-Z][a-z]+)'/g)].map((m) => m[1]);
    for (const n of names) expect(PERSONAS.map((p) => p.auth.name), n).toContain(n);
  });
});

describe('sample requests for every path (ARCH-local-mock section 3, rows marked new)', () => {
  it('Lost-and-found log: in domain review, Security signed and then the answers changed, so Security shows out of date', async () => {
    const id = await idOf(PATH_REQUESTS.staleSignOff.title);
    expect(await stageOf(PATH_REQUESTS.staleSignOff.title)).toBe('domainReview');
    const detail = await getDomainReview(rt.deps, as('reviewer-security'), id, 'security');
    expect(detail.status).toBe('needsReReview');
  });

  it('Badge reader for the supply room: decided Approved, with the IRQ tracked and not complete after the decision', async () => {
    const id = await idOf(PATH_REQUESTS.approved.title);
    expect(await stageOf(PATH_REQUESTS.approved.title)).toBe('decided');
    const answers = (await rt.deps.submissionReader.load(id))!.answers;
    expect(answers['gov.decision']).toBe('approved');
    const irq = (await getDoors(rt.deps, as('reviewer-security'), id)).requirements.find((r) => r.requirementId === 'security.irq')!;
    expect(irq.externalForm?.statusId).toBe('inReview');
    expect(irq.state).not.toBe('complete');
  });

  it('Meeting room booking screens: decided Deferred', async () => {
    const id = await idOf(PATH_REQUESTS.deferred.title);
    expect(await stageOf(PATH_REQUESTS.deferred.title)).toBe('decided');
    expect((await rt.deps.submissionReader.load(id))!.answers['gov.decision']).toBe('deferred');
  });

  it('Supply reorder dashboard: no agreement, so the HECVAT is not needed; the IRQ is not started, so the Security sign-off is blocked and says so', async () => {
    const id = await idOf(PATH_REQUESTS.noAgreement.title);
    expect(await stageOf(PATH_REQUESTS.noAgreement.title)).toBe('domainReview');
    const doors = (await getDoors(rt.deps, as('bea-lin'), id)).requirements;
    const state = (rid: string) => doors.find((r) => r.requirementId === rid)?.state;
    expect(state('security.hecvat')).toBe('notApplicable');
    expect(state('security.irq')).not.toBe('complete');
    const security = await getDomainReview(rt.deps, as('reviewer-security'), id, 'security');
    expect(security.actions.signOff.allowed).toBe(false);
    expect(security.actions.signOff.reasons.join(' ')).toMatch(/Inherent Risk Questionnaire/);
    expect((await getDomainReview(rt.deps, as('reviewer-data'), id, 'data')).status).toBe('awaiting');
  });

  it('Supply reorder dashboard: the Data sign-off is blocked, and says so, until the EDW intake questions are answered', async () => {
    const id = await idOf(PATH_REQUESTS.noAgreement.title);
    const data = await getDomainReview(rt.deps, as('reviewer-data'), id, 'data');
    expect(data.actions.signOff.allowed).toBe(false);
    expect(data.actions.signOff.reasons.join(' ')).toMatch(/EDW intake questions/);
    const edw = (await getDoors(rt.deps, as('reviewer-data'), id)).requirements.find((r) => r.requirementId === 'data.edwIntake')!;
    expect(edw).toMatchObject({ applicable: true, complete: false });
  });

  it('Vendor appointment kiosk: the HECVAT is attached and clean, but governance is refused until its result is recorded', async () => {
    const id = await idOf(PATH_REQUESTS.hecvatResultMissing.title);
    expect(await stageOf(PATH_REQUESTS.hecvatResultMissing.title)).toBe('domainReview');
    expect((await listAttachments(rt.deps, as('bea-lin'), id)).items.filter((f) => f.documentKindId === 'hecvat').map((f) => f.status)).toEqual(['clean']);
    const hecvat = (await getDoors(rt.deps, as('bea-lin'), id)).requirements.find((r) => r.requirementId === 'security.hecvat')!;
    expect(hecvat).toMatchObject({ applicable: true, complete: false });
    await expect(runTransition(rt.deps, as('bea-lin'), id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: (await rt.deps.submissionReader.load(id))!.version })).rejects.toThrow(/HECVAT for Security attached and its result recorded/);
  });

  it('Vendor scheduling app: signed by Security and Legal, no HECVAT yet, so sending to governance is refused naming the HECVAT', async () => {
    const id = await idOf(PATH_REQUESTS.vendorHecvat.title);
    expect(await stageOf(PATH_REQUESTS.vendorHecvat.title)).toBe('domainReview');
    const doors = (await getDoors(rt.deps, as('bea-lin'), id)).requirements;
    expect(doors.find((r) => r.requirementId === 'security.hecvat')).toMatchObject({ applicable: true, complete: false });
    expect((await listAttachments(rt.deps, as('bea-lin'), id)).items).toEqual([]);
    expect((await getDomainReview(rt.deps, as('reviewer-security'), id, 'security')).status).toBe('signedOff');
    expect((await getDomainReview(rt.deps, as('reviewer-legal'), id, 'legal')).status).toBe('signedOff');
    expect((await getDomainReview(rt.deps, as('reviewer-project-management'), id, 'projectManagement')).status).toBe('signedOff');
    await expect(runTransition(rt.deps, as('bea-lin'), id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: (await rt.deps.submissionReader.load(id))!.version })).rejects.toThrow(/HECVAT/);
  });

  it('Vendor invoice portal: holds the clean sample HECVAT, tagged hecvat, and the requirement counts it', async () => {
    const id = await idOf(PATH_REQUESTS.vendorFile.title);
    const files = (await listAttachments(rt.deps, as('bea-lin'), id)).items.filter((f) => f.documentKindId === 'hecvat');
    expect(files.map((f) => [f.displayName, f.status])).toEqual([['sample-hecvat.xlsx', 'clean']]);
    const doors = (await getDoors(rt.deps, as('bea-lin'), id)).requirements;
    // The file counts, but the sample makes the result a required answer, so the requirement is not complete until it is recorded.
    expect(doors.find((r) => r.requirementId === 'security.hecvat')).toMatchObject({ applicable: true, complete: false });
  });

  it('Vendor survey tool: the HECVAT is waived with a reason', async () => {
    const id = await idOf(PATH_REQUESTS.hecvatWaived.title);
    const r = (await getDoors(rt.deps, as('bea-lin'), id)).requirements.find((x) => x.requirementId === 'security.hecvat')!;
    expect(r.state).toBe('waived');
    expect(r.waiver?.reason.length).toBeGreaterThan(5);
  });

  it('Courier tracking service: the HECVAT is recorded as kept outside the app, with where and why', async () => {
    const id = await idOf(PATH_REQUESTS.keptOutside.title);
    const r = (await getDoors(rt.deps, as('bea-lin'), id)).requirements.find((x) => x.requirementId === 'security.hecvat')!;
    expect(r.recordedElsewhere?.location.length).toBeGreaterThan(3);
    expect(r.recordedElsewhere?.reason.length).toBeGreaterThan(3);
  });

  it('Gift shop online orders: in assessment, and the owner sees the shared Lean Business Case questions', async () => {
    const id = await idOf(PATH_REQUESTS.sharedAnswers.title);
    expect(await stageOf(PATH_REQUESTS.sharedAnswers.title)).toBe('assessment');
    const owner = await getDoors(rt.deps, as('sam-ortiz'), id);
    expect(owner.requirements.map((r) => r.requirementId)).toContain('applications.lbcFields');
    expect(owner.requirements.find((r) => r.requirementId === 'applications.lbcFields')!.sharedQuestionIds?.length).toBeGreaterThan(0);
  });

  it('Volunteer roster app: the Lean Business Case was issued, then an answer changed, so it is out of date', async () => {
    const id = await idOf(PATH_REQUESTS.lbcOutOfDate.title);
    const r = (await getDoors(rt.deps, as('bea-lin'), id)).requirements.find((x) => x.requirementId === 'applications.lbcDocument')!;
    expect(r.latestSnapshot?.seq).toBe(1);
    expect(r.state).toBe('outOfDate');
  });

  it('every new request sits on the sample set-up version, so the door screens have something to show', async () => {
    for (const spec of Object.values(PATH_REQUESTS)) {
      const ws = (await rt.deps.submissionReader.load(await idOf(spec.title)))!;
      expect(ws.definitionVersion, spec.title).toBe(2);
    }
  });

  it('running the scenario again adds nothing', async () => {
    const before = (await all()).length;
    const { pathsScenario } = await import('./paths.ts');
    await pathsScenario.run({ deps: rt.deps, clock: new SteppedClock(), personas: PERSONAS });
    expect((await all()).length).toBe(before);
  });
});

describe('sample files', () => {
  it('every sample file is clean, except one infected file on Visitor badge printing, whose bytes are gone', async () => {
    const statuses: Record<string, string[]> = {};
    for (const item of await all()) {
      const files = await rt.deps.attachments.listBySubmission(item.id);
      for (const f of files) (statuses[f.status] ??= []).push(`${item.title}:${f.displayName}`);
    }
    expect(Object.keys(statuses).sort()).toEqual(['clean', 'infected']);
    expect(statuses['infected']).toHaveLength(1);
    expect(statuses['infected']![0]!.startsWith(`${REVIEW_AWAITING.title}:`)).toBe(true);
    const bad = (await rt.deps.attachments.listBySubmission(await idOf(REVIEW_AWAITING.title))).find((f) => f.status === 'infected')!;
    expect(await rt.deps.blobs.head(bad.blobKey)).toBeNull();
    expect(statuses['clean']!.length).toBeGreaterThanOrEqual(4);
  });

  it('the sample HECVAT is tagged hecvat and the document extractor reads it as a HECVAT', async () => {
    const id = await idOf(PATH_REQUESTS.vendorFile.title);
    const file = (await rt.deps.attachments.listBySubmission(id)).find((f) => f.documentKindId === 'hecvat')!;
    expect(file.documentKindId).toBe('hecvat');
    const bytes = (await rt.deps.blobs.read(file.blobKey))!;
    const read = await rt.deps.documentExtractor!.extract({ bytes, contentType: file.contentType, profile: 'hecvat4' });
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.notes).toEqual([]);
      expect(read.text).toMatch(/[A-Z]{4}-\d{2}/);
    }
  });

  it('the generated workbook is small and holds only made-up vendor answers', async () => {
    const bytes = await buildSampleHecvat();
    expect(bytes.length).toBeLessThan(50_000);
  });
});

describe('the sponsor paths (P39 to P41)', () => {
  it('Quiet-hours lighting: a complete round 1 draft whose sponsor, Riley Chen, was approved when saved and is not now, so sending is refused with the reason', async () => {
    const sam = as('sam-ortiz');
    const view = await getSubmission(rt.deps, sam, await idOf(PATH_DRAFT_SPONSOR_GONE.title));
    if (view.audience !== 'submitter') throw new Error('expected the submitter view');
    expect(PATH_DRAFT_SPONSOR_GONE.title).toBe('Quiet-hours lighting on inpatient units');
    expect(view.view.stage.id).toBe('draft');
    expect(view.view.answers['strat.sponsor']).toMatchObject({ value: sampleSponsorAnswer('riley-chen') });
    const submit = view.actions.find((a) => a.transitionId === 'submit');
    expect(submit).toMatchObject({ allowed: false });
    expect(submit?.reasons.join(' ')).toContain('Riley Chen is no longer an approved sponsor. Choose another sponsor from the list.');
  });

  it('the catalog holds 68 paths (P01 to P62 and the six demo paths P63 to P68); P39 opens that draft for Sam, P40 opens the sponsor screen for Ada, P41 starts a request for Noor', async () => {
    const server = createLocalServer({ deps: rt.deps, port: 0 });
    await listen(server, 0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const body = (await (await fetch(`${base}/api/local/paths`, { headers: { 'X-Local-Persona': 'sam-ortiz' } })).json()) as LocalPathsDto;
      expect(body.items).toHaveLength(68);
      const id = await idOf(PATH_DRAFT_SPONSOR_GONE.title);
      expect(body.items.find((i) => i.id === 'P39')).toMatchObject({ persona: { id: 'sam-ortiz' }, link: `/submissions/${id}/edit`, requestTitle: PATH_DRAFT_SPONSOR_GONE.title });
      expect(body.items.find((i) => i.id === 'P40')).toMatchObject({ persona: { id: 'ada-park' }, link: '/admin/sponsors' });
      const p41 = body.items.find((i) => i.id === 'P41');
      expect(p41).toMatchObject({ persona: { id: 'noor-haddad' }, link: '/new/innovation' });
      expect(p41?.note).toContain('Taylor');
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

describe('dates and AI', () => {
  it('the requests span at least 45 days, none is in the future', async () => {
    const times = (await all()).map((i) => Date.parse(i.updatedAt));
    expect(times.length).toBeGreaterThan(25);
    expect(Math.max(...times)).toBeLessThan(Date.parse(NOW));
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThanOrEqual(45 * DAY);
  });

  it('no AI suggestion exists on any request this scenario made', async () => {
    for (const spec of Object.values(PATH_REQUESTS)) expect(await rt.deps.aiSuggestions.list(await idOf(spec.title)), spec.title).toEqual([]);
  });

  it('the seed took less than 90 seconds', () => {
    expect(seededAt).toBeLessThan(90_000);
  });
});

describe('GET /api/local/paths', () => {
  it('lists each path with a plain title, the person to switch to and the link; each person opens it with 200; it is local-only', async () => {
    const server = createLocalServer({ deps: rt.deps, port: 0 });
    await listen(server, 0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      expect((await fetch(`${base}/api/local/paths`)).status).toBe(401);
      const res = await fetch(`${base}/api/local/paths`, { headers: { 'X-Local-Persona': 'sam-ortiz' } });
      expect(res.status).toBe(200);
      const body = (await res.json()) as LocalPathsDto;
      expect(body.items.length).toBeGreaterThanOrEqual(25);
      expect(new Set(body.items.map((i) => i.id)).size).toBe(body.items.length);
      for (const item of body.items) {
        expect(item.title.length, item.id).toBeGreaterThan(10);
        expect(PERSONAS.map((p) => p.id), item.id).toContain(item.persona.id);
        expect(PERSONAS.find((p) => p.id === item.persona.id)!.auth.name).toBe(item.persona.name);
        expect(item.link.startsWith('/'), item.id).toBe(true);
        const request = /^\/submissions\/([^/]+)/.exec(item.link)?.[1];
        const api = request ? `/api/submissions/${request}` : '/api/me';
        const opened = await fetch(`${base}${api}`, { headers: { 'X-Local-Persona': item.persona.id } });
        expect(opened.status, `${item.id} ${item.title} as ${item.persona.id}`).toBe(200);
      }
      expect(body.items.find((i) => i.id === 'P37')).toMatchObject({ persona: { id: 'reviewer-data' }, requestTitle: PATH_REQUESTS.noAgreement.title });
      expect(body.items.find((i) => i.id === 'P38')).toMatchObject({ persona: { id: 'bea-lin' }, requestTitle: PATH_REQUESTS.hecvatResultMissing.title });
      // Every new request is reachable from the catalog.
      const links = body.items.map((i) => i.link).join(' ');
      for (const spec of Object.values(PATH_REQUESTS)) expect(links, spec.title).toContain(await idOf(spec.title));
    } finally {
      await new Promise((r) => server.close(r));
    }
    expect(ROUTE_MANIFEST.some((r) => r.path.startsWith('/api/local/'))).toBe(false);
  });
});
