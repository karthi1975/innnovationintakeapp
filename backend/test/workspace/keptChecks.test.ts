// The coordinator's side of kept checks (ARCH-ai-assistance 2.2): the open ones in the workspace view, and dismissing one.
// Real use-cases over the in-memory table; the IT request seeded by the front-door profile; made-up data only.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { buildTestDeps } from '../helpers/deps.ts';
import { DomainError } from '../../src/http/domainError.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { getSubmission, runTransition, saveAnswers } from '../../src/usecases/submissions/index.ts';
import { dismissKeptCheck, getWorkspaceView, listQueue, openKeptChecks } from '../../src/usecases/workspace/index.ts';
import { toWorkflowSubmission } from '../../src/usecases/submissions/workflowSubmission.ts';
import { E1_FINISH_ANSWERS, frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';

const person = (id: string) => {
  const p = PERSONAS.find((x) => x.id === id)!;
  return { ...p.auth, roles: [...p.auth.roles] };
};
const sam = person('sam-ortiz');
const bea = person('bea-lin');
const ada = person('ada-park');
const security = person('reviewer-security');

const TEXT = 'Nurses see patient data when they plan the day.';
const NONPUBLIC = 'route.nonPublicData';

async function sent() {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const id = (await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items.find((i) => i.title === frontDoorExample('E1').title)!.id;
  const ws = (await rt.deps.submissionReader.load(id))!;
  const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { ...E1_FINISH_ANSWERS, 'strat.problem': TEXT } as never, expectedVersion: ws.version });
  await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: saved.version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
  return { rt, id };
}

const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return 'none';
};

describe('open kept checks in the coordinator workspace view', () => {
  it('lists the question, the kept answer, the phrase, the recomputed quote and the domain the other answer would have added', async () => {
    const { rt, id } = await sent();
    const view = await getWorkspaceView(rt.deps, bea, id);
    const question = IT_REQUEST_DEFINITION.questions.find((q) => q.id === NONPUBLIC)!;
    expect(view.keptChecks).toEqual([{ questionId: NONPUBLIC, questionLabel: question.label, answerLabel: 'No', phrase: 'patient data', quote: TEXT, domains: [{ id: 'legal', label: 'Legal' }, { id: 'data', label: 'Data' }] }]);
    // Yes would add Data, and Legal too: the follow-up on patient or personal information is not answered yet, so it could still route Legal (D-80).
  });

  it('is absent when there is none, and an admin sees the same as the coordinator', async () => {
    const { rt, id } = await sent();
    expect((await getWorkspaceView(rt.deps, ada, id)).keptChecks).toHaveLength(1);
    await dismissKeptCheck(rt.deps, bea, id, NONPUBLIC);
    expect(await getWorkspaceView(rt.deps, bea, id)).not.toHaveProperty('keptChecks');
  });

  it('never reaches a requester-facing response, and the workspace view refuses a requester and a reviewer', async () => {
    const { rt, id } = await sent();
    const mine = await getSubmission(rt.deps, sam, id);
    expect(mine.audience).toBe('submitter');
    for (const word of ['keptChecks', 'checkKept', 'kept', 'dismiss']) expect(JSON.stringify(mine), word).not.toContain(word);
    expect(await code(getWorkspaceView(rt.deps, sam, id))).toBe('FORBIDDEN');
    expect(await code(getWorkspaceView(rt.deps, security, id))).toBe('FORBIDDEN');
  });

  it('omits the quote when it no longer recomputes (the description changed since), and keeps the check', async () => {
    const { rt, id } = await sent();
    const ws = toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);
    const def = (await rt.deps.definitions.getPublished(ws.typeId))!;
    const changed = { ...ws, answers: { ...ws.answers, 'strat.problem': 'Nurses cannot see their lists when they plan the day.' } };
    const [one] = openKeptChecks(def, changed, bea);
    expect(one).toMatchObject({ questionId: NONPUBLIC, questionLabel: expect.any(String), answerLabel: 'No', phrase: 'patient data' });
    expect(one).not.toHaveProperty('quote');
  });
});

describe('dismissing a kept check', () => {
  it('sets dismissedAt, keeps the record, removes it from the view and from the coordinator attention, and writes one staff-only audit entry', async () => {
    const { rt, id } = await sent();
    const queue = async () => (await rt.deps.attention.list({ oid: bea.oid, roles: [...bea.roles] })).filter((i) => i.submissionId === id);
    expect(await queue()).toHaveLength(1);
    const r = await dismissKeptCheck(rt.deps, bea, id, NONPUBLIC);
    expect(r).toMatchObject({ questionId: NONPUBLIC, dismissedAt: expect.any(String), keptChecks: [], version: (await rt.deps.submissionReader.load(id))!.version });
    const stored = (await rt.deps.submissionReader.load(id))!;
    const kept = (stored.extra['routing'] as { checkKept: { questionId: string; phrase: string; answer: string; dismissedAt?: string }[] }).checkKept;
    expect(kept).toEqual([{ questionId: NONPUBLIC, phrase: 'patient data', answer: 'no', at: expect.any(String), dismissedAt: r.dismissedAt }]);
    expect(await queue()).toEqual([]);
    const events = (await rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'keptCheckDismissed');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ visibility: 'staff', actor: { oid: bea.oid }, detail: { questionId: NONPUBLIC } });
    expect((await rt.deps.submissionReader.history(id, { staff: false })).items.map((e) => e.action)).not.toContain('keptCheckDismissed');
  });

  it('is idempotent: a second dismissal returns the first time and writes nothing more', async () => {
    const { rt, id } = await sent();
    const first = await dismissKeptCheck(rt.deps, bea, id, NONPUBLIC);
    const versionAfterFirst = (await rt.deps.submissionReader.load(id))!.version;
    const second = await dismissKeptCheck(rt.deps, ada, id, NONPUBLIC);
    expect(second.dismissedAt).toBe(first.dismissedAt);
    expect((await rt.deps.submissionReader.load(id))!.version).toBe(versionAfterFirst);
    expect((await rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'keptCheckDismissed')).toHaveLength(1);
  });

  it('is for the coordinator and an admin only: a requester and a reviewer get FORBIDDEN, nobody signed in gets UNAUTHENTICATED, and nothing changes', async () => {
    const { rt, id } = await sent();
    expect(await code(dismissKeptCheck(rt.deps, sam, id, NONPUBLIC))).toBe('FORBIDDEN');
    expect(await code(dismissKeptCheck(rt.deps, security, id, NONPUBLIC))).toBe('FORBIDDEN');
    expect(await code(dismissKeptCheck(rt.deps, undefined as never, id, NONPUBLIC))).toBe('UNAUTHENTICATED');
    expect((await getWorkspaceView(rt.deps, bea, id)).keptChecks).toHaveLength(1);
    expect(await code(dismissKeptCheck(rt.deps, ada, id, NONPUBLIC))).toBe('none');
  });

  it('answers NOT_FOUND for a question that has no kept check, and for a request that does not exist', async () => {
    const { rt, id } = await sent();
    expect(await code(dismissKeptCheck(rt.deps, bea, id, 'route.usesAI'))).toBe('NOT_FOUND');
    expect(await code(dismissKeptCheck(rt.deps, bea, 'MISSING', NONPUBLIC))).toBe('NOT_FOUND');
  });
});

describe('the coordinator work queue', () => {
  const row = async (rt: Awaited<ReturnType<typeof sent>>['rt'], id: string) => (await listQueue(rt.deps, bea, 'itRequest', 'domainReview', {})).items.find((i) => i.id === id);

  it('says in words that the requester kept an answer, while the request is with the domains; Dismiss takes it back to the stage wording', async () => {
    const { rt, id } = await sent();
    expect((await row(rt, id))?.attentionReason).toBe('The requester kept an answer the description may contradict');
    await dismissKeptCheck(rt.deps, bea, id, NONPUBLIC);
    expect((await row(rt, id))?.attentionReason).toBe('Waiting for the domain reviewers');
  });

  it('a request sent with no kept check keeps the stage wording', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    const id = (await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items.find((i) => i.title === frontDoorExample('E1').title)!.id;
    const ws = (await rt.deps.submissionReader.load(id))!;
    const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { ...E1_FINISH_ANSWERS, 'strat.problem': 'Nurses cannot see their lists when they plan the day.' } as never, expectedVersion: ws.version });
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: saved.version });
    expect((await row(rt, id))?.attentionReason).toBe('Waiting for the domain reviewers');
  });

  it('the domains keep their own attention items while the check is open', async () => {
    const { rt, id } = await sent();
    const items = await rt.deps.attention.list({ oid: security.oid, roles: [...security.roles] });
    expect(items.some((i) => i.submissionId === id)).toBe(true);
  });
});
