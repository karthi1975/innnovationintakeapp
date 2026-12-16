// IR-A15 (ARCH-ai-assistance 2.2, D-74): the server side of "check before Send". On `submit` the server reruns the word checks on the
// saved answers; a check not listed in `keptChecks` refuses the step with CHECKS_UNANSWERED; kept checks are stored on the routing record
// for staff and raise an attention item for the intake coordinator. Definitions without cues behave as before.
import { describe, expect, it } from 'vitest';
import { ERROR_STATUS } from '@intake/shared/api/common';
import { buildTestDeps } from '../helpers/deps.ts';
import { DomainError } from '../../src/http/domainError.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { getSubmission, runTransition, saveAnswers } from '../../src/usecases/submissions/index.ts';
import { E1_FINISH_ANSWERS, frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';

const person = (id: string) => {
  const p = PERSONAS.find((x) => x.id === id)!;
  return { ...p.auth, roles: [...p.auth.roles] };
};
const sam = person('sam-ortiz');
const bea = person('bea-lin');

// "patient" is a cue of the nonpublic-data question; the answer given is No.
const TEXT = 'Nurses cannot see patient data when they plan the day.';
const NONPUBLIC = 'route.nonPublicData';

async function ready(extra: Record<string, unknown> = {}, text: string | null = TEXT) {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const title = frontDoorExample('E1').title;
  const page = await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 });
  const id = page.items.find((i) => i.title === title)!.id;
  const ws = (await rt.deps.submissionReader.load(id))!;
  const answers = { ...E1_FINISH_ANSWERS, ...(text !== null ? { 'strat.problem': text } : {}), ...extra };
  const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: answers as never, expectedVersion: ws.version });
  return { rt, id, version: saved.version };
}

const refusal = async (p: Promise<unknown>): Promise<DomainError> => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e;
    throw e;
  }
  throw new Error('expected a refusal');
};

describe('submit with checks before Send', () => {
  it('refuses with CHECKS_UNANSWERED (409) naming how many are left, and changes nothing', async () => {
    const { rt, id, version } = await ready();
    const e = await refusal(runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version }));
    expect(e.code).toBe('CHECKS_UNANSWERED');
    expect(ERROR_STATUS[e.code]).toBe(409);
    expect(e.message).toBe('1 answer still needs a check before you send.');
    expect(Object.keys(e.extras.fieldErrors ?? {})).toEqual([NONPUBLIC]);
    const after = (await rt.deps.submissionReader.load(id))!;
    expect(after.stage).toBe('draft');
    expect(after.version).toBe(version);
  });

  it('a listed check for another phrase or question does not count', async () => {
    const { rt, id, version } = await ready();
    const e = await refusal(runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'student data' }, { questionId: 'route.usesAI', phrase: 'patient data' }] }));
    expect(e.code).toBe('CHECKS_UNANSWERED');
  });

  it('sends when the check is listed, and stores it on the routing record (no quote, no text)', async () => {
    const { rt, id, version } = await ready();
    const r = await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    expect(r.toStage).toBe('domainReview');
    const stored = (await rt.deps.submissionReader.load(id))!;
    const routing = stored.extra['routing'] as { checkKept?: unknown[]; results: unknown[] };
    expect(routing.results.length).toBeGreaterThan(0);
    expect(routing.checkKept).toEqual([{ questionId: NONPUBLIC, phrase: 'patient data', answer: 'no', at: expect.any(String) }]);
    expect(JSON.stringify(routing.checkKept)).not.toContain('Nurses');
  });

  it('the requester never sees the record of a kept check; staff do', async () => {
    const { rt, id, version } = await ready();
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    const mine = await getSubmission(rt.deps, sam, id);
    expect(mine.audience).toBe('submitter');
    expect(JSON.stringify(mine)).not.toContain('checkKept');
    const staff = await getSubmission(rt.deps, bea, id);
    expect(staff.audience).toBe('staff');
    expect(JSON.stringify(staff)).toContain('checkKept');
  });

  it('a check that no longer exists needs nothing: the requester changed the answer, or the text no longer mentions the phrase', async () => {
    const changed = await ready({ [NONPUBLIC]: 'yes', 'basics.involvesPHI': false });
    const a = await runTransition(changed.rt.deps, sam, changed.id, { transitionId: 'submit', expectedVersion: changed.version });
    expect(a.toStage).toBe('domainReview');
    expect(((await changed.rt.deps.submissionReader.load(changed.id))!.extra['routing'] as { checkKept?: unknown }).checkKept).toBeUndefined();
    const reworded = await ready({}, 'Nurses cannot see their lists when they plan the day.');
    const b = await runTransition(reworded.rt.deps, sam, reworded.id, { transitionId: 'submit', expectedVersion: reworded.version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    expect(b.toStage).toBe('domainReview');
    expect(((await reworded.rt.deps.submissionReader.load(reworded.id))!.extra['routing'] as { checkKept?: unknown }).checkKept).toBeUndefined();
  });

  it('keptChecks on a step other than submit is ignored', async () => {
    const { rt, id, version } = await ready();
    const r = await runTransition(rt.deps, sam, id, { transitionId: 'withdraw', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    expect(r.toStage).toBe('withdrawn');
    expect(((await rt.deps.submissionReader.load(id))!.extra['routing'] as { checkKept?: unknown } | undefined)?.checkKept).toBeUndefined();
  });
});

describe('history and the honest Send action', () => {
  it('writes one staff-only routing.checkKept entry per kept check: question id and phrase, no answer text, no quote', async () => {
    const { rt, id, version } = await ready();
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    const staff = (await rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'routing.checkKept');
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({ visibility: 'staff', actor: { oid: sam.oid }, detail: { questionId: NONPUBLIC, phrase: 'patient data' } });
    expect(JSON.stringify(staff[0])).not.toContain('Nurses');
    const mine = (await rt.deps.submissionReader.history(id, { staff: false })).items;
    expect(mine.map((e) => e.action)).not.toContain('routing.checkKept');
    expect(mine.map((e) => e.action)).toContain('submit');
  });

  it('writes no entry when nothing was kept', async () => {
    const { rt, id, version } = await ready({}, 'Nurses cannot see their lists when they plan the day.');
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version });
    expect((await rt.deps.submissionReader.history(id, { staff: true })).items.map((e) => e.action)).not.toContain('routing.checkKept');
  });

  it('the submit action carries pendingChecks while a check is unanswered, and none when there is no check', async () => {
    const { rt, id } = await ready();
    const mine = await getSubmission(rt.deps, sam, id);
    const submit = mine.actions.find((a) => a.transitionId === 'submit')!;
    expect(submit).toMatchObject({ allowed: true, reasons: [], pendingChecks: 1 });
    const clean = await ready({}, 'Nurses cannot see their lists when they plan the day.');
    const plain = (await getSubmission(clean.rt.deps, sam, clean.id)).actions.find((a) => a.transitionId === 'submit')!;
    expect(plain).not.toHaveProperty('pendingChecks');
  });
});

describe('attention for the intake coordinator', () => {
  it('a kept check puts the request on the coordinator role queue even while it is with the domains', async () => {
    const clean = await ready({}, 'Nurses cannot see their lists when they plan the day.');
    await runTransition(clean.rt.deps, sam, clean.id, { transitionId: 'submit', expectedVersion: clean.version });
    expect((await clean.rt.deps.attention.list({ oid: bea.oid, roles: [...bea.roles] })).filter((i) => i.submissionId === clean.id)).toEqual([]);

    const { rt, id, version } = await ready();
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version, keptChecks: [{ questionId: NONPUBLIC, phrase: 'patient data' }] });
    const items = (await rt.deps.attention.list({ oid: bea.oid, roles: [...bea.roles] })).filter((i) => i.submissionId === id);
    expect(items).toHaveLength(1);
    expect(items[0]!.target).toBe('ROLE#ba');
    // The requester has nothing waiting from it.
    expect((await rt.deps.attention.list({ oid: sam.oid, roles: [...sam.roles] })).filter((i) => i.submissionId === id)).toEqual([]);
  });
});
