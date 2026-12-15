import { beforeAll, describe, expect, it } from 'vitest';
import { buildTestDeps, type TestRuntime } from '../../../../test/helpers/deps.ts';
import { getDoors } from '../../../usecases/doors/index.ts';
import { getDomainReview, signOff } from '../../../usecases/review/index.ts';
import { getSubmission, runTransition } from '../../../usecases/submissions/index.ts';
import { confirmRouting, getRoutingPreview, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import { NOT_CONFIRMED } from '../../../usecases/workspace/routingState.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { PATH_CATALOG, resolvePaths } from '../paths/catalog.ts';
import { SAMPLE_SPONSORS } from '../sampleSponsors.ts';
import { SEEDED_REFERENCES } from '../seedReferences.ts';
import { runSeed } from '../index.ts';
import { SEED_AGE_DAYS, SteppedClock } from '../steppedClock.ts';
import { BA_TRIAGE_ASSIGNED } from './ba.ts';
import { DEMO_CONFIRM_ROUTING, DEMO_FIVE_REVIEWERS, DEMO_GOVERNANCE, DEMO_START_ASSESSMENT, DEMO_TO_GOVERNANCE, INNOVATION_NOT_ROUTED_REASON, INNOVATION_ROUTED_REASON } from './demo.ts';
import { PATH_SCENARIOS, SCENARIOS } from './index.ts';
import { PAGING_ASSIGNED } from './paging.ts';
import { SAM_TRIAGE } from './submitter.ts';

const as = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!.auth });
// A fixed start, so the references (they carry the year) and the dates do not depend on the day the test runs.
const CLOCK_START = '2026-10-01T09:00:00.000Z';
const OWNERS = ['sam-ortiz', 'jamie-doe', 'noor-haddad'];

/** The five reviewers asked on "Discharge-day reminder texts": the persona that holds each domain. */
const FIVE = { ai: 'reviewer-ai', applications: 'reviewer-applications-portfolio', data: 'reviewer-data', innovation: 'reviewer-innovation', projectManagement: 'reviewer-project-management' } as const;

async function seed(): Promise<TestRuntime> {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { clockStart: CLOCK_START, sampleSetup: true });
  return rt;
}

async function everyRequest(rt: TestRuntime) {
  const out: { owner: string; id: string; title: string; reference?: string; stage: string }[] = [];
  for (const owner of OWNERS) {
    let cursor: string | undefined;
    do {
      const page = await rt.deps.submissionReader.listByUser(personaOid(owner), { limit: 100, ...(cursor ? { cursor } : {}) });
      for (const i of page.items) out.push({ owner, id: i.id, title: i.title, stage: i.stage, ...(i.reference ? { reference: i.reference } : {}) });
      cursor = page.cursor;
    } while (cursor);
  }
  return out;
}

let rt: TestRuntime;
let all: Awaited<ReturnType<typeof everyRequest>>;
const find = (title: string) => {
  const hit = all.find((r) => r.title === title);
  if (!hit) throw new Error(`no seeded request "${title}"`);
  return hit;
};
const load = (title: string) => rt.deps.submissionReader.load(find(title).id).then((ws) => ws!);
const actionOf = async (who: string, title: string, transitionId: string) => {
  const view = await getSubmission(rt.deps, as(who), find(title).id);
  const action = view.actions.find((a) => a.transitionId === transitionId);
  if (!action) throw new Error(`${who} is not offered "${transitionId}" on "${title}"`);
  return action;
};
const routed = async (title: string): Promise<string[]> => (await getRoutingPreview(rt.deps, as('bea-lin'), find(title).id)).routedDomains.slice().sort();

beforeAll(async () => {
  rt = await seed();
  all = await everyRequest(rt);
}, 120_000);

describe('reference numbers (D-66)', () => {
  it('"Discharge-day reminder texts" is INN-2026-0001 and "Prior-authorization status board" is INN-2026-0004', () => {
    expect(find('Discharge-day reminder texts').reference).toBe('INN-2026-0001');
    expect(find('Prior-authorization status board').reference).toBe('INN-2026-0004');
  });

  it('every request that existed before the demo-ready change still has the reference it had', () => {
    const titles = Object.keys(SEEDED_REFERENCES);
    expect(titles).toHaveLength(75);
    for (const title of titles) expect(find(title).reference, title).toBe(SEEDED_REFERENCES[title]);
  });

  it('the new requests are numbered after every older request of their type', () => {
    const number = (ref: string) => Number(ref.slice(-4));
    const oldestNumbers = Object.values(SEEDED_REFERENCES).filter((r) => r.startsWith('INN-')).map(number);
    for (const idea of [DEMO_CONFIRM_ROUTING, DEMO_TO_GOVERNANCE]) {
      expect(Object.keys(SEEDED_REFERENCES), idea.title).not.toContain(idea.title);
      expect(number(find(idea.title).reference!), idea.title).toBeGreaterThan(Math.max(...oldestNumbers));
    }
    // Every request with a reference is either an old one or one of the two new ones.
    const unknown = all.filter((r) => r.reference && SEEDED_REFERENCES[r.title] === undefined).map((r) => r.title).sort();
    expect(unknown).toEqual([DEMO_CONFIRM_ROUTING.title, DEMO_TO_GOVERNANCE.title].sort());
  });
});

describe('the zero-typing demo run on Innovation', () => {
  it('a. "Discharge-day reminder texts": in domain review, routed to AI, Applications / Portfolio, Data, Innovation and Project Management, nobody signed, nothing blocks any of the five sign-offs', async () => {
    const title = DEMO_FIVE_REVIEWERS.title;
    expect(title).toBe(SAM_TRIAGE.title);
    const ws = await load(title);
    expect(ws.stage).toBe('domainReview');
    expect(ws.submitter.oid).toBe(personaOid('sam-ortiz'));
    expect(await routed(title)).toEqual(['ai', 'applications', 'data', 'innovation', 'projectManagement']);
    expect(ws.domainReviews.map((r) => r.domain).sort()).toEqual(['ai', 'applications', 'data', 'innovation', 'projectManagement']);
    expect(ws.domainReviews.every((r) => r.status === 'awaiting')).toBe(true);
    const preview = await getRoutingPreview(rt.deps, as('bea-lin'), ws.id);
    expect(preview.confirmation.state).toBe('confirmed');
    expect(preview.rows.find((r) => r.domain === 'innovation')).toMatchObject({ routed: true, manualDecision: { routed: true, reason: INNOVATION_ROUTED_REASON } });
    for (const [domain, persona] of Object.entries(FIVE)) {
      const review = await getDomainReview(rt.deps, as(persona), ws.id, domain);
      expect(review.status, domain).toBe('awaiting');
      expect(review.actions.signOff, domain).toMatchObject({ allowed: true, reasons: [] });
    }
    // Everything the analyst could confirm or mark is done.
    const work = await getWorkspaceView(rt.deps, as('bea-lin'), ws.id);
    expect(work.carried.filter((c) => c.status === 'suggested')).toEqual([]);
    expect(work.pendingPublish).toEqual([]);
  });

  it('b. "Prior-authorization status board": in governance (EAC), Security, Data and Project Management signed, Innovation not routed, the decision saved but not recorded, assigned to Ada Park, and Record decision is open to the administrator and the analyst', async () => {
    const title = DEMO_GOVERNANCE.title;
    expect(title).toBe(BA_TRIAGE_ASSIGNED.title);
    const ws = await load(title);
    expect(ws.stage).toBe('governance');
    expect(ws.submitter.oid).toBe(personaOid('sam-ortiz'));
    expect(ws.assignee).toMatchObject({ oid: personaOid('ada-park'), name: 'Ada Park' });
    expect(await routed(title)).toEqual(['data', 'projectManagement', 'security']);
    expect(ws.domainReviews.map((r) => [r.domain, r.status]).sort()).toEqual([['data', 'signedOff'], ['projectManagement', 'signedOff'], ['security', 'signedOff']]);
    for (const r of ws.domainReviews) expect(r.comment?.length ?? 0, r.domain).toBeGreaterThan(10);
    expect(new Set(ws.domainReviews.map((r) => r.comment)).size).toBe(3);
    const preview = await getRoutingPreview(rt.deps, as('bea-lin'), ws.id);
    expect(preview.rows.find((r) => r.domain === 'innovation')).toMatchObject({ routed: false, manualDecision: { routed: false, reason: INNOVATION_NOT_ROUTED_REASON } });
    expect(INNOVATION_NOT_ROUTED_REASON).toBe('A service improvement for staff, not a new product.');
    // The three decision answers are saved; the decision itself is not recorded.
    expect(ws.answers['gov.body']).toBe('eac');
    expect(ws.answers['gov.decision']).toBe('approved');
    expect(ws.answers['gov.date']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ws.answers['gov.conditions']).toBeUndefined();
    expect((await getWorkspaceView(rt.deps, as('ada-park'), ws.id)).pendingPublish).toEqual([]);
    for (const who of ['ada-park', 'bea-lin']) expect(await actionOf(who, title, 'recordDecision'), who).toMatchObject({ allowed: true, reasons: [] });
    expect((await getWorkspaceView(rt.deps, as('ada-park'), ws.id)).assignedToMe).toBe(true);
    const events = (await rt.deps.submissionReader.history(ws.id, { staff: true }, { limit: 200 })).items;
    expect(events.some((e) => e.toStage === 'decided')).toBe(false);
    // The owner has not been told a decision yet.
    const mine = await getSubmission(rt.deps, as('sam-ortiz'), ws.id);
    expect(mine.audience === 'submitter' && mine.view.decision).toBeFalsy();
  });

  it('c. a request in triage with round 2 answered and marked, the carried answers confirmed, so Start assessment is allowed', async () => {
    const title = DEMO_START_ASSESSMENT.title;
    const ws = await load(title);
    expect(ws.stage).toBe('triage');
    expect(ws.assignee?.oid).toBe(personaOid('bea-lin'));
    expect(await actionOf('bea-lin', title, 'startAssessment')).toMatchObject({ allowed: true, reasons: [] });
    const work = await getWorkspaceView(rt.deps, as('bea-lin'), ws.id);
    // Round 2 is the form open in triage; the round 3 suggestion can be confirmed only once the assessment has started.
    expect(work.carried.filter((c) => c.viewId === 'round2' && c.status === 'suggested')).toEqual([]);
    expect(work.pendingPublish).toEqual([]);
  });

  it('d. a request in assessment with round 3 answered and Innovation decided; routing is determined but not confirmed, so only "Confirm routing" is left', async () => {
    const title = DEMO_CONFIRM_ROUTING.title;
    const ws = await load(title);
    expect(ws.stage).toBe('assessment');
    const preview = await getRoutingPreview(rt.deps, as('bea-lin'), ws.id);
    expect(preview.determined).toBe(true);
    expect(preview.pending).toEqual([]);
    expect(preview.confirmation.state).toBe('notConfirmed');
    expect(preview.routedDomains.slice().sort()).toEqual(['architecture', 'projectManagement']);
    const send = await actionOf('bea-lin', title, 'sendToDomains');
    expect(send).toMatchObject({ allowed: false });
    expect(send.reasons).toEqual([NOT_CONFIRMED]);
    const work = await getWorkspaceView(rt.deps, as('bea-lin'), ws.id);
    expect(work.carried.filter((c) => c.status === 'suggested')).toEqual([]);
    expect(work.pendingPublish).toEqual([]);
  });

  it('e. a request in domain review where every routed domain has signed off, so Send to governance is allowed', async () => {
    const title = DEMO_TO_GOVERNANCE.title;
    const ws = await load(title);
    expect(ws.stage).toBe('domainReview');
    expect(ws.domainReviews.map((r) => [r.domain, r.status]).sort()).toEqual([['architecture', 'signedOff'], ['projectManagement', 'signedOff']]);
    expect(await actionOf('bea-lin', title, 'toGovernance')).toMatchObject({ allowed: true, reasons: [] });
  });

  it('all five belong to a submitter persona, and the two new requests have clear made-up titles', () => {
    for (const title of [DEMO_FIVE_REVIEWERS.title, DEMO_GOVERNANCE.title, DEMO_START_ASSESSMENT.title, DEMO_CONFIRM_ROUTING.title, DEMO_TO_GOVERNANCE.title]) {
      expect(['sam-ortiz', 'jamie-doe'], title).toContain(find(title).owner);
    }
    expect(DEMO_CONFIRM_ROUTING.title).toBe('Night-shift meal pre-order page');
    expect(DEMO_TO_GOVERNANCE.title).toBe('Campus shuttle schedule display');
  });

  it('path P11 has its own request: assigned to the analyst, a few round 2 answers saved privately, and one approved question waiting to be sent', async () => {
    const ws = await load(PAGING_ASSIGNED.title);
    expect(ws.stage).toBe('triage');
    expect(ws.assignee?.oid).toBe(personaOid('bea-lin'));
    const work = await getWorkspaceView(rt.deps, as('bea-lin'), ws.id);
    expect(work.pendingPublish.length).toBe(4);
    expect(PAGING_ASSIGNED.title).not.toBe(DEMO_GOVERNANCE.title);
  });
});

describe('a presenter walks the demo run from start to finish (paths P63 to P68), on a fresh seed', () => {
  it('each step opens with its own buttons and the next request is ready', async () => {
    const w = await seed();
    const people = await everyRequest(w);
    const idOf = (title: string) => people.find((r) => r.title === title)!.id;
    const read = async (who: string, id: string) => (await getSubmission(w.deps, as(who), id)).actions;
    const version = async (id: string) => (await w.deps.submissionReader.load(id))!.version;
    const stage = async (id: string) => (await w.deps.submissionReader.load(id))!.stage;
    const bea = as('bea-lin');

    // P63 Start assessment.
    const c = idOf(DEMO_START_ASSESSMENT.title);
    await runTransition(w.deps, bea, c, { transitionId: 'startAssessment', expectedVersion: await version(c) });
    expect(await stage(c)).toBe('assessment');

    // P64 Confirm routing, then Send to domain review.
    const d = idOf(DEMO_CONFIRM_ROUTING.title);
    await confirmRouting(w.deps, bea, d, { expectedVersion: await version(d) });
    expect((await read('bea-lin', d)).find((a) => a.transitionId === 'sendToDomains')).toMatchObject({ allowed: true });
    await runTransition(w.deps, bea, d, { transitionId: 'sendToDomains', expectedVersion: await version(d) });
    expect(await stage(d)).toBe('domainReview');

    // P65 Each of the five reviewers signs off; then the request can go to governance.
    const a = idOf(DEMO_FIVE_REVIEWERS.title);
    for (const [domain, persona] of Object.entries(FIVE)) {
      const review = (await w.deps.submissionReader.load(a))!.domainReviews.find((r) => r.domain === domain)!;
      await signOff(w.deps, as(persona), a, domain, { comment: 'No concerns.', expectedVersion: review.version ?? 0 });
    }
    expect((await read('bea-lin', a)).find((x) => x.transitionId === 'toGovernance')).toMatchObject({ allowed: true });

    // P66 Send an all-signed request to governance.
    const e = idOf(DEMO_TO_GOVERNANCE.title);
    await runTransition(w.deps, bea, e, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: await version(e) });
    expect(await stage(e)).toBe('governance');

    // P67 The administrator records the approval. P68 The submitter reads it.
    const b = idOf(DEMO_GOVERNANCE.title);
    await runTransition(w.deps, as('ada-park'), b, { transitionId: 'recordDecision', expectedVersion: await version(b) });
    expect(await stage(b)).toBe('decided');
    const result = await getSubmission(w.deps, as('sam-ortiz'), b);
    expect(result.audience === 'submitter' && result.view.decision?.answers['gov.decision']).toBe('approved');
    expect(result.audience === 'submitter' && result.view.stage.id).toBe('decided');
  });
});

describe('every path P01 to P68: what the person has to do', () => {
  // How the step each path names is checked. `allowed`: its transition (or the reviewer's sign-off) is open now.
  // `atMostTwo`: it is blocked, but by at most two reasons, which the person clears with a button or at most two typed answers.
  type Step =
    | { kind: 'allowed'; transition: string }
    | { kind: 'atMostTwo'; transition: string }
    | { kind: 'signOff'; mode: 'allowed' | 'atMostTwo' }
    | { kind: 'exception'; reason: string }
    | { kind: 'noStep'; reason: string };
  const allowed = (transition: string): Step => ({ kind: 'allowed', transition });
  const atMostTwo = (transition: string): Step => ({ kind: 'atMostTwo', transition });
  const signOffOpen: Step = { kind: 'signOff', mode: 'allowed' };
  const exception = (reason: string): Step => ({ kind: 'exception', reason });
  const noStep = (reason: string): Step => ({ kind: 'noStep', reason });
  const readOnly = noStep('a read-only screen: nothing to type');

  const TABLE: Record<string, Step> = {
    P01: exception('a blank first request: typing the form is the path'),
    P02: exception('AI mode: the idea text the person types is the path'),
    P03: noStep('empty lists: nothing to do'),
    P04: exception('an unfinished draft: answering what is open is the path'),
    P05: exception('a draft with a required answer empty: answering it is the path'),
    P06: atMostTwo('respondInfo'),
    P07: noStep('uploads a file'),
    P08: readOnly,
    P09: noStep('undo with a reason (one typed answer)'),
    P10: noStep('assign and confirm the carried answers: buttons only'),
    P11: allowed('requestInfo'),
    P12: atMostTwo('sendToDomains'),
    P13: signOffOpen,
    P14: signOffOpen,
    P15: noStep('files on a request: nothing to type'),
    P16: noStep('resolve a flag with a reason (one typed answer)'),
    P17: exception('shows that governance is refused while sign-offs are missing'),
    P18: allowed('toGovernance'),
    P19: atMostTwo('recordDecision'),
    P20: signOffOpen,
    P21: readOnly,
    P22: readOnly,
    P23: readOnly,
    P24: readOnly,
    P25: allowed('reopen'),
    P26: noStep('tracks the questionnaire status after the decision (a choice)'),
    P27: exception('shows that the Security sign-off is blocked until the questionnaire is completed'),
    P28: { kind: 'signOff', mode: 'atMostTwo' },
    P29: exception('shows that governance is refused until a HECVAT is attached'),
    P30: noStep('downloads a file'),
    P31: noStep('waive with a reason (one typed answer)'),
    P32: noStep('reads where a HECVAT is kept'),
    P33: noStep('types one shared answer'),
    P34: noStep('issues the Lean Business Case again: buttons only'),
    P35: exception('the administrator edits the request type: changing its wording is the path, and it is not a request'),
    P36: noStep('test switches'),
    P37: exception('shows that the Data sign-off is blocked until the EDW intake questions are answered'),
    P38: exception('shows that governance is refused until the HECVAT result is recorded'),
    P39: exception('a draft whose sponsor is no longer approved: choosing another is the path'),
    P40: exception('the administrator adds a sponsor: typing the sponsor details is the path, and it is not a request'),
    P41: exception('a sponsor who is not on the list: typing a name is the path'),
    P42: atMostTwo('sendToDomains'),
    P43: exception('the routing rule is not met: overriding it with a reason is the path'),
    P44: signOffOpen,
    P45: allowed('recordDecision'),
    P46: readOnly,
    P47: exception('a draft with one required answer empty: answering it is the path'),
    P48: noStep('opens a queue'),
    P49: signOffOpen,
    P50: atMostTwo('sendToDomains'),
    P51: signOffOpen,
    P52: atMostTwo('sendToDomains'),
    P53: signOffOpen,
    P54: atMostTwo('sendToDomains'),
    P55: signOffOpen,
    P56: atMostTwo('sendToDomains'),
    P57: signOffOpen,
    P58: atMostTwo('sendToDomains'),
    P59: signOffOpen,
    P60: atMostTwo('sendToDomains'),
    P61: signOffOpen,
    P62: atMostTwo('sendToDomains'),
    P63: allowed('startAssessment'),
    P64: atMostTwo('sendToDomains'),
    P65: signOffOpen,
    P66: allowed('toGovernance'),
    P67: allowed('recordDecision'),
    P68: readOnly,
  };

  it('the table names every path of the catalog, and nothing else', () => {
    expect(Object.keys(TABLE).sort()).toEqual(PATH_CATALOG.map((p) => p.id).sort());
    expect(PATH_CATALOG).toHaveLength(68);
    for (const id of PATH_CATALOG.map((p) => p.id)) {
      const step = TABLE[id]!;
      if (step.kind === 'exception' || step.kind === 'noStep') expect(step.reason.length, id).toBeGreaterThan(10);
    }
    // The exceptions are the paths that show being blocked or incomplete.
    expect(Object.entries(TABLE).filter(([, s]) => s.kind === 'exception').map(([id]) => id)).toEqual(['P01', 'P02', 'P04', 'P05', 'P17', 'P27', 'P29', 'P35', 'P37', 'P38', 'P39', 'P40', 'P41', 'P43', 'P47']);
  });

  it('every path resolves to its request and its person can read it', async () => {
    const resolved = await resolvePaths(rt.deps, PERSONAS);
    expect(resolved.items.map((i) => i.id)).toEqual(PATH_CATALOG.map((p) => p.id));
    for (const spec of PATH_CATALOG) {
      const item = resolved.items.find((i) => i.id === spec.id)!;
      const id = /^\/submissions\/([^/]+)/.exec(item.link)?.[1];
      expect(Boolean(id), spec.id).toBe(spec.request !== undefined);
      if (id) {
        const view = await getSubmission(rt.deps, as(spec.persona), id);
        expect(view.audience, spec.id).toBe(spec.persona === 'sam-ortiz' || spec.persona === 'jamie-doe' ? 'submitter' : 'staff');
      }
      if (spec.screen === 'domain' && id) expect((await getDomainReview(rt.deps, as(spec.persona), id, spec.domain!)).domain, spec.id).toBe(spec.domain);
    }
  });

  it('the step of every path is open now, or blocked by at most two things, or is a listed exception', async () => {
    const resolved = await resolvePaths(rt.deps, PERSONAS);
    for (const spec of PATH_CATALOG) {
      const step = TABLE[spec.id]!;
      const item = resolved.items.find((i) => i.id === spec.id)!;
      const id = /^\/submissions\/([^/]+)/.exec(item.link)?.[1];
      const actionsOf = async () => (await getSubmission(rt.deps, as(spec.persona), id!)).actions;
      switch (step.kind) {
        case 'allowed': {
          const action = (await actionsOf()).find((a) => a.transitionId === step.transition);
          expect(action, `${spec.id} ${step.transition}`).toMatchObject({ allowed: true, reasons: [] });
          break;
        }
        case 'atMostTwo': {
          const action = (await actionsOf()).find((a) => a.transitionId === step.transition);
          expect(action, `${spec.id} ${step.transition}`).toBeDefined();
          expect(action!.reasons.length, `${spec.id} ${step.transition}: ${action!.reasons.join(' | ')}`).toBeLessThanOrEqual(2);
          break;
        }
        case 'signOff': {
          const review = await getDomainReview(rt.deps, as(spec.persona), id!, spec.domain!);
          if (step.mode === 'allowed') expect(review.actions.signOff, spec.id).toMatchObject({ allowed: true });
          else expect(review.actions.signOff.reasons.length, spec.id).toBeLessThanOrEqual(2);
          break;
        }
        default:
          break;
      }
    }
  });

  it('the exceptions that are blocked are blocked, and each needs at most two typed answers to get past', async () => {
    const resolved = await resolvePaths(rt.deps, PERSONAS);
    const idOfPath = (pathId: string) => /^\/submissions\/([^/]+)/.exec(resolved.items.find((i) => i.id === pathId)!.link)![1]!;
    const reasonsOf = async (pathId: string, who: string, transition: string) => (await getSubmission(rt.deps, as(who), idOfPath(pathId))).actions.find((a) => a.transitionId === transition)!;
    // The unfinished drafts say what is left; the others are blocked by a requirement that is not done yet.
    expect((await reasonsOf('P04', 'sam-ortiz', 'submit')).reasons).toHaveLength(4); // P04 stops at question 4: four answers are left (the draft itself is the path)
    expect((await reasonsOf('P05', 'jamie-doe', 'submit')).reasons).toHaveLength(2);
    expect((await reasonsOf('P17', 'bea-lin', 'toGovernance')).allowed).toBe(false);
    expect((await reasonsOf('P29', 'bea-lin', 'toGovernance')).reasons).toHaveLength(1);
    expect((await reasonsOf('P38', 'bea-lin', 'toGovernance')).reasons).toHaveLength(1);
    expect((await reasonsOf('P39', 'sam-ortiz', 'submit')).reasons).toHaveLength(1);
    expect((await reasonsOf('P43', 'bea-lin', 'sendToDomains')).reasons).toHaveLength(1);
    expect((await reasonsOf('P47', 'jamie-doe', 'submit')).reasons).toHaveLength(1);
    expect((await getDomainReview(rt.deps, as('reviewer-security'), idOfPath('P27'), 'security')).actions.signOff.reasons).toHaveLength(1);
    // P37 and P28 share a request: three EDW questions are required, one is answered, so two typed answers open the sign-off.
    const data = await getDomainReview(rt.deps, as('reviewer-data'), idOfPath('P37'), 'data');
    expect(data.actions.signOff).toMatchObject({ allowed: false });
    const doors = await getDoors(rt.deps, as('reviewer-data'), idOfPath('P37'));
    const left = ['door.customerLocation', 'door.needsData', 'door.dataPurpose'].filter((q) => doors.answers[q] === undefined);
    expect(left).toEqual(['door.needsData', 'door.dataPurpose']);
  });

  it('every new path title starts with "Demo:" and they run P63 to P68 in the order a presenter walks them', () => {
    const demo = PATH_CATALOG.filter((p) => Number(p.id.slice(1)) >= 63);
    expect(demo.map((p) => p.id)).toEqual(['P63', 'P64', 'P65', 'P66', 'P67', 'P68']);
    for (const p of demo) expect(p.title.startsWith('Demo: '), p.id).toBe(true);
    expect(demo.map((p) => p.persona)).toEqual(['bea-lin', 'bea-lin', 'reviewer-ai', 'bea-lin', 'ada-park', 'sam-ortiz']);
  });
});

describe('running the seed again', () => {
  const snapshot = async (w: TestRuntime) => {
    const out: Record<string, unknown> = {};
    for (const r of await everyRequest(w)) {
      const ws = (await w.deps.submissionReader.load(r.id))!;
      const events = (await w.deps.submissionReader.history(r.id, { staff: true }, { limit: 500 })).items.length;
      out[r.id] = { title: r.title, stage: ws.stage, version: ws.version, updatedAt: ws.updatedAt, assignee: ws.assignee?.oid, reviews: ws.domainReviews.map((d) => [d.domain, d.status, d.version]), answers: Object.keys(ws.answers).length, events };
    }
    return out;
  };

  it('creates nothing and changes nothing: the seed itself, then every scenario run again', async () => {
    const w = await seed();
    const before = await snapshot(w);
    expect(Object.keys(before).length).toBeGreaterThan(70);
    const again = await runSeed(w.deps, undefined, { clockStart: CLOCK_START, sampleSetup: true });
    expect(again).toMatchObject({ freshStore: false, scenarios: [] });
    for (const scenario of [...SCENARIOS, ...PATH_SCENARIOS]) await scenario.run({ deps: w.deps, clock: new SteppedClock('2027-01-01T00:00:00.000Z'), personas: PERSONAS });
    expect(await snapshot(w)).toEqual(before);
  });
});

describe('made-up content only', () => {
  const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
  /** A name is two capitalized words in a row. The only people named are the personas, the sample sponsors and the made-up "Pat Example". */
  const NAME = /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g;
  const KNOWN = new Set([...PERSONAS.map((p) => p.auth.name), ...SAMPLE_SPONSORS.map((s) => s.name), 'Pat Example']);

  const texts = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(texts) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);

  it('no answer holds an email address, and no answer or comment names anyone but a persona or a sample sponsor', async () => {
    for (const r of all) {
      const ws = (await rt.deps.submissionReader.load(r.id))!;
      for (const [q, value] of Object.entries(ws.answers)) {
        // A chosen sponsor is stored as the list holds it, with the sample address of that sponsor (the reserved example.org).
        if (q === 'strat.sponsor') {
          expect(JSON.stringify(value).replaceAll('@example.org', ''), `${r.title} ${q}`).not.toMatch(EMAIL);
          continue;
        }
        for (const t of texts(value)) {
          expect(t, `${r.title} ${q}`).not.toMatch(EMAIL);
          for (const m of t.match(NAME) ?? []) expect(KNOWN.has(m), `${r.title} ${q}: "${m}"`).toBe(true);
        }
      }
      for (const review of ws.domainReviews) {
        for (const t of texts(review.comment)) {
          expect(t, `${r.title} ${review.domain}`).not.toMatch(EMAIL);
          for (const m of t.match(NAME) ?? []) expect(KNOWN.has(m), `${r.title} ${review.domain}: "${m}"`).toBe(true);
        }
      }
    }
  });

  it('the reasons and comments written on the demo requests name no one and hold no email address', async () => {
    let checked = 0;
    for (const title of [DEMO_FIVE_REVIEWERS.title, DEMO_GOVERNANCE.title, DEMO_START_ASSESSMENT.title, DEMO_CONFIRM_ROUTING.title, DEMO_TO_GOVERNANCE.title]) {
      const ws = await load(title);
      const events = (await rt.deps.submissionReader.history(ws.id, { staff: true }, { limit: 500 })).items;
      for (const t of [...events.flatMap((e) => texts([e.reason])), ...ws.domainReviews.flatMap((r) => texts([r.comment]))]) {
        expect(t, title).not.toMatch(EMAIL);
        expect(t.match(NAME) ?? [], `${title}: ${t}`).toEqual([]);
        checked += 1;
      }
    }
    // Four routing decisions and five sign-off comments, at least.
    expect(checked).toBeGreaterThanOrEqual(9);
  });

  it('the dates of the demo requests are in order: nothing is dated before it was made, and the decision date is not after the last change', async () => {
    for (const title of [DEMO_FIVE_REVIEWERS.title, DEMO_GOVERNANCE.title, DEMO_START_ASSESSMENT.title, DEMO_CONFIRM_ROUTING.title, DEMO_TO_GOVERNANCE.title]) {
      const ws = await load(title);
      const events = (await rt.deps.submissionReader.history(ws.id, { staff: true }, { limit: 500 })).items;
      const times = events.map((e) => e.at);
      expect(times, title).toEqual(times.slice().sort());
      expect(Date.parse(ws.createdAt), title).toBeGreaterThanOrEqual(Date.parse(CLOCK_START));
      expect(ws.updatedAt >= ws.createdAt, title).toBe(true);
      expect(ws.stageEnteredAt >= ws.createdAt, title).toBe(true);
      for (const r of ws.domainReviews) if (r.signedOffAt) expect(r.signedOffAt >= r.openedAt, `${title} ${r.domain}`).toBe(true);
    }
    const governed = await load(DEMO_GOVERNANCE.title);
    expect(`${String(governed.answers['gov.date'])}T23:59:59.999Z` >= governed.updatedAt).toBe(true);
    // The clock starts 60 days before "now" (SEED_AGE_DAYS); the last request is still dated before it, and the demo run is the latest of all.
    const now = new Date(Date.parse(CLOCK_START) + SEED_AGE_DAYS * 86_400_000).toISOString();
    const latest = (await Promise.all(all.map((r) => rt.deps.submissionReader.load(r.id).then((ws) => ws!.updatedAt)))).sort().at(-1)!;
    expect(latest < now).toBe(true);
    expect(latest).toBe((await load(DEMO_GOVERNANCE.title)).updatedAt);
  });
});
