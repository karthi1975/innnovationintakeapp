import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import type { HandlerDeps } from '../../../http/types.ts';
import { getDoors } from '../../../usecases/doors/index.ts';
import { getDomainReview, signOff } from '../../../usecases/review/index.ts';
import { getRoutingPreview, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import { getSubmission, runTransition, saveAnswers } from '../../../usecases/submissions/index.ts';
import { PERSONAS } from '../../personas.ts';
import { SAMPLE_SPONSORS } from '../sampleSponsors.ts';
import { runSeed } from '../index.ts';
import { apiFor, PEOPLE } from '../../../../test/helpers/api.ts';
import { E1_FINISH_ANSWERS, E1_ROUTED_WHEN_SENT, FRONT_DOOR_EXAMPLES, REVIEWER_PERSONA, frontDoorExample, type ExampleKey } from './examples.ts';

const seeded = async () => {
  const rt = await buildTestDeps({ bootstrap: false });
  const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  return { rt, deps: rt.deps, report };
};

const person = (id: string) => {
  const p = PERSONAS.find((x) => x.id === id)!;
  return { ...p.auth, roles: [...p.auth.roles] };
};

/** Every request of every persona (a request has one owner, so none is counted twice). */
async function everyRequest(deps: HandlerDeps) {
  const out = [];
  for (const p of PERSONAS) {
    const page = await deps.submissionReader.listByUser(p.auth.oid, { limit: 100 });
    for (const item of page.items) out.push((await deps.submissionReader.load(item.id))!);
  }
  return out;
}

async function find(deps: HandlerDeps, key: ExampleKey) {
  const spec = frontDoorExample(key);
  const mine = await everyRequest(deps);
  return { spec, ws: mine.find((w) => w.answers['basics.title'] === spec.title)! };
}

describe('front-door seed profile (ARCH-intelligent-routing §7.5)', () => {
  it('gives one catalog entry, the sample sponsors, and nine IT requests and no request of any other type', async () => {
    const { deps, report } = await seeded();
    const catalog = await deps.definitions.listCatalog();
    expect(catalog.map((c) => [c.id, c.publishedVersion])).toEqual([['itRequest', 1]]);
    expect(await deps.definitions.listVersions('itRequest')).toEqual([1]);
    expect(report).toMatchObject({ freshStore: true, scenarios: ['frontDoorExamples'], sampleDraftCreated: false, sampleSetup: false });
    // All seven sample sponsors, and the one the classic seed would deactivate is still active.
    const sponsors = await deps.sponsors.list();
    expect(sponsors.map((s) => s.id).sort()).toEqual(SAMPLE_SPONSORS.map((s) => s.id).sort());
    expect(sponsors.every((s) => s.active)).toBe(true);
    const all = await everyRequest(deps);
    expect(all).toHaveLength(9);
    expect(FRONT_DOOR_EXAMPLES.map((e) => e.key)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9']);
    expect(new Set(all.map((w) => w.typeId))).toEqual(new Set(['itRequest']));
  });

  it.each(FRONT_DOOR_EXAMPLES.map((e) => [e.key] as const))('%s is in the stage, state and routing §7.5 gives', async (key) => {
    const { deps } = await seeded();
    const { spec, ws } = await find(deps, key);
    expect(ws.stage).toBe(spec.stage);
    expect(ws.submitter.oid).toBe(person(spec.owner).oid);
    expect(ws.reference ?? null).toBe(spec.reference);
    expect(ws.domainReviews.map((r) => r.domain).sort()).toEqual([...spec.routed].sort());
    expect(ws.domainReviews.filter((r) => r.status === 'signedOff').map((r) => r.domain).sort()).toEqual([...spec.signed].sort());
    // The sponsor was chosen from the approved list.
    expect(ws.answers['strat.sponsor']).toMatchObject({ sponsorId: expect.stringMatching(/^sample-sponsor-/) });
  });

  it('E1 is a draft with Part A complete, Part B Q1 No, Q2 Yes, Q3 No, and Q4 to Q9 open', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E1');
    expect(ws.stage).toBe('draft');
    expect(ws.reference ?? null).toBeNull();
    for (const q of ['basics.title', 'strat.sponsor', 'strat.problem', 'basics.beneficiaries', 'basics.expectedOutcome', 'basics.successMeasure']) expect(ws.answers[q], q).toBeDefined();
    expect([ws.answers['route.existingService'], ws.answers['route.universityHosted'], ws.answers['route.agreement']]).toEqual(['no', 'yes', 'no']);
    for (const q of ['route.newDesign', 'route.nonPublicData', 'route.application', 'route.newProduct', 'route.usesAI', 'route.effort']) expect(ws.answers[q], q).toBeUndefined();
  });

  it('answers the patient and personal information and safety questions as D-80 and D-81 describe', async () => {
    const { deps } = await seeded();
    const e2 = (await find(deps, 'E2')).ws.answers;
    expect([e2['basics.involvesPHI'], e2['route.outsideParty'], e2['route.safety']]).toEqual(['yes', 'no', 'yes']);
    const e4 = (await find(deps, 'E4')).ws.answers;
    expect([e4['route.nonPublicData'], e4['basics.involvesPHI'], e4['route.outsideParty']]).toEqual(['yes', 'no', undefined]);
    for (const key of ['E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9'] as const) {
      const a = (await find(deps, key)).ws.answers;
      expect(a['route.safety'], key).toBe('no');
    }
    // E1's remaining answers, once finished, also say no to safety.
    expect(E1_FINISH_ANSWERS['route.safety']).toBe('no');
  });

  it('E2 has all eight reviews open and unanswered, with Innovation not routed', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E2');
    expect(ws.domainReviews).toHaveLength(8);
    expect(ws.domainReviews.every((r) => r.status !== 'signedOff')).toBe(true);
    expect(ws.domainReviews.some((r) => r.domain === 'innovation')).toBe(false);
    const doors = await getDoors(deps, person(REVIEWER_PERSONA.data), ws.id);
    expect(Object.keys(doors.answerRevs)).toEqual([]);
  });

  it('B-1: the requester of E3 reads each routed domain\'s status, never its questions or answers (not in the request, not in the doors overview)', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E3');
    const jamie = person('jamie-doe');
    const staff = await getDoors(deps, person(REVIEWER_PERSONA.architecture), ws.id);
    const typed = Object.entries(staff.answers).filter(([id]) => id.startsWith('tech.'));
    expect(typed.length).toBeGreaterThan(0);
    const overview = await getDoors(deps, jamie, ws.id);
    expect(overview.requirements).toEqual([]);
    expect(overview.answers).toEqual({});
    const items = overview.submitterItems ?? [];
    expect(items.map((i) => i.domain).sort()).toEqual(['applications', 'architecture', 'projectManagement', 'security']);
    for (const i of items) expect(i, i.requirementId).not.toHaveProperty('content');
    const detail = JSON.stringify(await getSubmission(deps, jamie, ws.id));
    for (const [id, value] of typed) {
      expect(JSON.stringify(overview).includes(`"${id}"`), id).toBe(false);
      expect(detail.includes(`"${id}"`), id).toBe(false);
      if (typeof value === 'string' && value.length > 12) {
        expect(JSON.stringify(overview).includes(value), id).toBe(false);
        expect(detail.includes(value), id).toBe(false);
      }
    }
  });

  it('C-1: the coordinator is never told to confirm routing: the definition needs no confirmation, so the preview says so and carries no "not confirmed" words', async () => {
    const { deps } = await seeded();
    for (const key of ['E3', 'E6'] as const) {
      const { ws } = await find(deps, key);
      const preview = await getRoutingPreview(deps, person('bea-lin'), ws.id);
      expect(preview.confirmationNeeded, key).toBe(false);
      expect(preview.confirmation.state, key).toBe('confirmed');
      expect(preview.confirmation.reasons, key).toEqual([]);
      expect(JSON.stringify(preview)).not.toMatch(/not been confirmed|Confirm routing/i);
    }
  });

  it('C-6: an answer to a question whose visibility condition is false is not saved, and one left behind by a changed parent is dropped when the request is sent', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E1');
    const sam = person('sam-ortiz');
    const kinds = { selected: ['newApp'] };
    // Hidden: "Do you need an application?" is unanswered, so its kinds follow-up is not on the form yet.
    const first = await saveAnswers(deps, sam, ws.id, { viewId: 'round1', answers: { 'route.applicationKinds': kinds }, expectedVersion: ws.version });
    expect(first.savedQuestionIds).toEqual([]);
    expect((await deps.submissionReader.load(ws.id))!.answers['route.applicationKinds']).toBeUndefined();
    // Shown: the parent answer and the follow-up together are kept.
    const second = await saveAnswers(deps, sam, ws.id, { viewId: 'round1', answers: { 'route.application': 'yes', 'route.applicationKinds': kinds }, expectedVersion: first.version });
    expect(second.savedQuestionIds.sort()).toEqual(['route.application', 'route.applicationKinds']);
    // The parent changes to No: the follow-up is hidden but still stored until the request is sent.
    const third = await saveAnswers(deps, sam, ws.id, { viewId: 'round1', answers: { ...E1_FINISH_ANSWERS, 'route.application': 'no' }, expectedVersion: second.version });
    expect((await deps.submissionReader.load(ws.id))!.answers['route.applicationKinds']).toBeDefined();
    await runTransition(deps, sam, ws.id, { transitionId: 'submit', expectedVersion: third.version });
    const sent = (await deps.submissionReader.load(ws.id))!;
    expect(sent.answers['route.applicationKinds']).toBeUndefined();
    expect(sent.answers['route.application']).toBe('no');
  });

  it('C-7: a reviewer whose domain is not routed to a request gets the same plain sentence whether they read the review or try to sign off', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E2');
    const innovation = person(REVIEWER_PERSONA.innovation);
    const read = await getDomainReview(deps, innovation, ws.id, 'innovation').then(() => undefined, (e: Error) => e.message);
    const write = await signOff(deps, innovation, ws.id, 'innovation', { expectedVersion: 1 }).then(() => undefined, (e: Error) => e.message);
    expect(read).toBe("You don't have access to do this.");
    expect(write).toBe(read);
  });

  it('E3: Architecture has answered three of its six required questions; Applications and Project Management have none', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E3');
    const revs = async (domain: keyof typeof REVIEWER_PERSONA) => Object.keys((await getDoors(deps, person(REVIEWER_PERSONA[domain]), ws.id)).answerRevs);
    expect(await revs('architecture')).toEqual(expect.arrayContaining(['tech.archAlignment', 'tech.scalability', 'tech.techDebt']));
    const arch = (await revs('architecture')).filter((q) => ['tech.archAlignment', 'tech.scalability', 'tech.techDebt', 'tech.infrastructure', 'ops.reliability', 'ops.vendorLockIn'].includes(q));
    expect(arch).toHaveLength(3);
    expect(await revs('applications')).toEqual(expect.not.arrayContaining(['fin.capex']));
    expect(await revs('projectManagement')).toEqual(expect.not.arrayContaining(['tech.effort']));
    const signed = ws.domainReviews.find((r) => r.domain === 'security')!;
    expect(signed.comment).toBeTruthy();
  });

  it('E4 has every sign-off carrying a comment, and the coordinator can send it to governance', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E4');
    expect(ws.domainReviews.every((r) => r.status === 'signedOff' && !!r.comment)).toBe(true);
    await runTransition(deps, person('bea-lin'), ws.id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: ws.version });
    expect((await deps.submissionReader.load(ws.id))!.stage).toBe('governance');
  });

  it('E5 was decided "Approved", with no conditions text (D-90)', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E5');
    expect(ws.stage).toBe('decided');
    expect(ws.answers['gov.decision']).toBe('approved');
    expect(ws.answers['gov.conditions']).toBeUndefined();
    expect(ws.answers['gov.body']).toBe('eac');
  });

  it('no seeded example carries a kept check: "student portal" alone no longer raises one (D-75), E5 included', async () => {
    const { deps } = await seeded();
    for (const spec of FRONT_DOOR_EXAMPLES) {
      const { ws } = await find(deps, spec.key);
      expect((await getWorkspaceView(deps, person('bea-lin'), ws.id)).keptChecks, spec.key).toBeUndefined();
    }
  });

  it('E6 waits in triage with nothing routed', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E6');
    expect(ws.stage).toBe('triage');
    expect(ws.domainReviews).toEqual([]);
  });

  it('E7 waits in governance with three signed-off domains whose comments differ on sign-in, and E1 to E6 keep their references', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E7');
    expect(ws.stage).toBe('governance');
    expect(ws.reference).toBe('ITR-2026-0006');
    expect(ws.answers['gov.decision']).toBeUndefined();
    const comments = Object.fromEntries(ws.domainReviews.map((r) => [r.domain, r.comment]));
    expect(Object.keys(comments).sort()).toEqual(['applications', 'projectManagement', 'security']);
    expect(comments['security']).toContain('only if the page uses the university sign-in');
    expect(comments['applications']).toContain('no changes to sign-in are needed');
    for (const key of ['E2', 'E3', 'E4', 'E5', 'E6'] as const) expect((await find(deps, key)).ws.reference, key).toBe(frontDoorExample(key).reference);
  });

  it('E8 and E9 wait in governance for a decision: owners sam-ortiz and jamie-doe, ITR-2026-0007 and 0008, every routed domain signed with a comment, no decision recorded', async () => {
    const { deps } = await seeded();
    const expected = {
      E8: { owner: 'sam-ortiz', reference: 'ITR-2026-0007', title: 'Room booking screens outside conference rooms', routed: ['architecture', 'projectManagement', 'security'] },
      E9: { owner: 'jamie-doe', reference: 'ITR-2026-0008', title: 'Shared inbox tool for the facilities help desk', routed: ['applications', 'data', 'projectManagement'] },
    } as const;
    for (const key of ['E8', 'E9'] as const) {
      const want = expected[key];
      const spec = frontDoorExample(key);
      expect(spec, key).toMatchObject({ owner: want.owner, reference: want.reference, title: want.title, stage: 'governance', nextStepBy: 'bea-lin' });
      expect([...spec.routed].sort(), key).toEqual([...want.routed]);
      expect([...spec.signed].sort(), key).toEqual([...want.routed]);
      const { ws } = await find(deps, key);
      expect(ws.stage, key).toBe('governance');
      expect(ws.reference, key).toBe(want.reference);
      expect(ws.submitter.oid, key).toBe(person(want.owner).oid);
      expect(ws.answers['gov.decision'], key).toBeUndefined();
      expect(ws.answers['gov.date'], key).toBeUndefined();
      expect(ws.answers['gov.body'], key).toBe('eac');
      expect(ws.domainReviews.map((r) => r.domain).sort(), key).toEqual([...want.routed]);
      for (const r of ws.domainReviews) {
        expect(r.status, `${key} ${r.domain}`).toBe('signedOff');
        expect(r.comment, `${key} ${r.domain}`).toBeTruthy();
      }
      // Nothing was left open: the request carries no kept check.
      expect((await getWorkspaceView(deps, person('bea-lin'), ws.id)).keptChecks, key).toBeUndefined();
    }
  });

  it('E1 to E7 keep their references and states when E8 and E9 are added (they are made after E7)', async () => {
    const { deps } = await seeded();
    const pinned = {
      E1: [null, 'draft'],
      E2: ['ITR-2026-0001', 'domainReview'],
      E3: ['ITR-2026-0002', 'domainReview'],
      E4: ['ITR-2026-0003', 'domainReview'],
      E5: ['ITR-2026-0004', 'decided'],
      E6: ['ITR-2026-0005', 'triage'],
      E7: ['ITR-2026-0006', 'governance'],
    } as const;
    for (const [key, [reference, stage]] of Object.entries(pinned) as [ExampleKey, readonly [string | null, string]][]) {
      const { ws } = await find(deps, key);
      expect(ws.reference ?? null, key).toBe(reference);
      expect(ws.stage, key).toBe(stage);
      expect(frontDoorExample(key).reference, key).toBe(reference);
    }
    const { ws: e4 } = await find(deps, 'E4');
    expect(e4.domainReviews.every((r) => r.status === 'signedOff')).toBe(true);
    expect(e4.answers['gov.decision']).toBeUndefined();
    expect((await find(deps, 'E5')).ws.answers['gov.decision']).toBe('approved');
    expect((await find(deps, 'E7')).ws.answers['gov.decision']).toBeUndefined();
  });

  it('every example has its own title, and the words of E8 and E9 give the keyword checks and the AI routing nothing about AI, an agreement, patient information or safety', async () => {
    const titles = FRONT_DOOR_EXAMPLES.map((e) => e.title);
    expect(new Set(titles).size).toBe(titles.length);
    const banned = /\b(ai|machine learning|artificial|automat\w*|smart|assistant|predict\w*|vendor|supplier|contract\w*|agreement|licen[cs]e\w*|subscription|terms|patient\w*|clinical|personal|medical|health|diagnos\w*|safe\w*|harm\w*|injur\w*|hazard\w*|risk\w*|cloud|hosted|external|outside the|third|company|provider|partner|names?|phone|address\w*)\b/i;
    const { deps } = await seeded();
    for (const key of ['E8', 'E9'] as const) {
      const { ws } = await find(deps, key);
      const text = Object.values(ws.answers).filter((v): v is string => typeof v === 'string').join('\n');
      expect(text.length, key).toBeGreaterThan(200);
      expect(text.match(banned)?.[0], key).toBeUndefined();
    }
  });

  it('finishing E1 with the answers of §7.5 and sending it opens the five reviews', async () => {
    const { deps } = await seeded();
    const { ws } = await find(deps, 'E1');
    const sam = person('sam-ortiz');
    const saved = await saveAnswers(deps, sam, ws.id, { viewId: 'round1', answers: E1_FINISH_ANSWERS, expectedVersion: ws.version });
    await runTransition(deps, sam, ws.id, { transitionId: 'submit', expectedVersion: saved.version });
    const sent = (await deps.submissionReader.load(ws.id))!;
    expect(sent.stage).toBe('domainReview');
    // E8 and E9 hold ITR-2026-0007 and 0008, so the first request a tester sends is the ninth.
    expect(sent.reference).toBe('ITR-2026-0009');
    expect(sent.domainReviews.map((r) => r.domain).sort()).toEqual([...E1_ROUTED_WHEN_SENT].sort());
    expect(sent.domainReviews).toHaveLength(5);
  });

  it('a second run creates nothing', async () => {
    const { deps } = await seeded();
    const before = (await everyRequest(deps)).map((w) => [w.id, w.version]);
    const again = await runSeed(deps, undefined, { profile: 'frontDoor' });
    expect(again).toMatchObject({ freshStore: false, scenarios: [], bootstrap: { catalogCreated: [], published: [] } });
    expect((await everyRequest(deps)).map((w) => [w.id, w.version])).toEqual(before);
    expect(await deps.sponsors.list()).toHaveLength(SAMPLE_SPONSORS.length);
  });

  it('nothing is dated after the seed start by more than a few days', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor', clockStart: '2026-10-11T12:00:00.000Z' });
    const all = await everyRequest(rt.deps);
    for (const w of all) expect(w.createdAt >= '2026-10-11T12:00:00.000Z' && w.createdAt < '2026-10-20T00:00:00.000Z', w.id).toBe(true);
  });
});

describe('the classic profile is the default and is unchanged', () => {
  it('with no profile, the nine types are bootstrapped as before and no example request exists', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    const report = await runSeed(rt.deps, []);
    expect(report.bootstrap.published).toHaveLength(9);
    expect((await rt.deps.definitions.listCatalog()).some((c) => c.id === 'itRequest')).toBe(false);
  });
});

describe('LOCAL_ITR_AI: AI-suggested routing answers on the IT request (IR-12)', () => {
  const itemOf = async (rt: Awaited<ReturnType<typeof buildTestDeps>>) => {
    const r = await apiFor(rt.deps)('types.list', 'sam');
    return (r.body.items as { id: string; aiDraft: boolean; publishedVersion: number | null }[]).find((t) => t.id === 'itRequest')!;
  };

  it('off (the default): version 1 has no AI task and /api/types reports aiDraft false', async () => {
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    expect(await itemOf(rt)).toMatchObject({ publishedVersion: 1, aiDraft: false });
    expect((await rt.deps.definitions.getPublished('itRequest'))?.aiTasks).toEqual([]);
  });

  it('on: version 1 carries the prefill task and the ai settings, and /api/types reports aiDraft true', async () => {
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
    const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrAi: true });
    expect(report.bootstrap.published).toEqual([{ typeId: 'itRequest', version: 1 }]);
    expect(await itemOf(rt)).toMatchObject({ publishedVersion: 1, aiDraft: true });
    const def = await rt.deps.definitions.getPublished('itRequest');
    expect(def?.aiTasks.map((t) => t.kind)).toEqual(['prefill']);
    // The 13 routing questions, and the three of D-80 and D-81 (patient or personal information, outside party, safety).
    expect(def?.questions.filter((q) => q.ai !== undefined)).toHaveLength(16);
  });

  it('on: the nine examples are still seeded', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrAi: true });
    expect(report.scenarios).toHaveLength(1);
    expect(await everyRequest(rt.deps)).toHaveLength(FRONT_DOOR_EXAMPLES.length);
  });

  it('brief on, with the checks layer: version 1 carries the nine door drafts after the checks task, aiDraft stays false, and the examples are seeded', async () => {
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
    const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrChecksAi: true, itrBrief: true });
    expect(report.bootstrap.published).toEqual([{ typeId: 'itRequest', version: 1 }]);
    expect(await itemOf(rt)).toMatchObject({ publishedVersion: 1, aiDraft: false });
    const def = await rt.deps.definitions.getPublished('itRequest');
    expect(def?.aiTasks.map((t) => t.kind)).toEqual(['prefill', ...Array(9).fill('doorDraft')]);
    expect(await everyRequest(rt.deps)).toHaveLength(FRONT_DOOR_EXAMPLES.length);
  });

  it('insights on alone: one committeeSummary task with insights, and the nine examples (E7 to E9 in governance) are seeded', async () => {
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrInsights: true });
    const def = await rt.deps.definitions.getPublished('itRequest');
    expect(def?.aiTasks.map((t) => [t.kind, t.insights])).toEqual([['committeeSummary', true]]);
    expect(await everyRequest(rt.deps)).toHaveLength(FRONT_DOOR_EXAMPLES.length);
    expect((await find(rt.deps, 'E7')).ws.stage).toBe('governance');
  });

  it('brief on alone: nine door drafts and nothing else', async () => {
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrBrief: true });
    const def = await rt.deps.definitions.getPublished('itRequest');
    expect(def?.aiTasks.every((t) => t.kind === 'doorDraft' && t.version === 2)).toBe(true);
    expect(def?.aiTasks).toHaveLength(9);
  });
});
