export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The end-to-end smoke test over HTTP (ARCH-local-mock L08). Against a running local server it walks the main path of one request
// as the people who would do each step, then shows the AI switch and the virus-check switch doing their jobs. It makes no AI call
// (the AI step uses the Unavailable switch, which fails before any call), never resets data, adds one request titled
// "Smoke test <time>", restores every switch it touched, and stops at the first failure naming the step in plain words.
import { LOCAL_CONTROL_VALUES, type LocalControlId, type LocalControlSwitches } from '@intake/shared/api/localControls';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { sampleSponsorAnswer } from '../seed/sampleSponsors.ts';
import { buildSampleHecvat } from '../seed/paths/hecvat.ts';
import { syntheticAnswers } from '../seed/scenarios/synthetic.ts';
import { at, Http, isObject, listAt, numberAt, sayError, sleep, SmokeFailure, textAt, type Json, type Reply } from './http.ts';

export interface SmokeOptions {
  /** Where the local server listens, e.g. http://127.0.0.1:3001. */
  base: string;
  /** One line per step as it finishes. Default: nothing. */
  log?: (line: string) => void;
  /** The clock, for the request's title. Default: now. */
  now?: () => Date;
  /** How long to wait for a virus check or an AI job, in milliseconds. Default 30 seconds. */
  waitMs?: number;
}

export interface SmokeReport {
  /** The steps that passed. */
  passed: number;
  total: number;
  durationMs: number;
  title: string;
  submissionId?: string;
  reference?: string;
  /** Switches that could not be put back (empty when all were restored). */
  notRestored: string[];
}

const SAM = 'sam-ortiz';
const JAMIE = 'jamie-doe';
const BEA = 'bea-lin';

/** Answers to round 2 that make the Data, Security, Legal and Project Management domains apply, and the HECVAT too (a vendor agreement). */
const FACTS: Record<string, AnswerValue> = { 'fact.existingServiceScope': false, 'fact.hasAgreement': true, 'fact.estimatedHours': 10, 'fact.newNonPublicDataAccess': true };

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface Step {
  name: string;
  /** May return a short note for the log line. */
  run: () => Promise<string | void>;
}

const word = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export async function runSmoke(options: SmokeOptions): Promise<SmokeReport> {
  const http = new Http(options.base.replace(/\/+$/, ''));
  const log = options.log ?? (() => undefined);
  const waitMs = options.waitMs ?? 30_000;
  const started = Date.now();
  const clock = options.now ?? (() => new Date());
  const stamp = clock().toISOString().slice(0, 19).replace('T', ' ');
  const title = `Smoke test ${stamp.slice(11)}`;

  // ── what the steps share ──
  const state: { id?: string; reference?: string; routed: string[]; definition?: Pick<Definition, 'views' | 'questions'>; original?: LocalControlSwitches; touched: Set<LocalControlId>; people: { id: string; roles: string[] }[]; oids: Record<string, string> } = {
    routed: [],
    touched: new Set(),
    people: [],
    oids: {},
  };
  let stepName = 'Start';
  const fail = (detail: string): never => {
    throw new SmokeFailure(stepName, detail);
  };
  const expect = (reply: Reply, status: number, what: string): Reply => {
    if (reply.status !== status) fail(`${what} should have answered ${status}, but it answered ${sayError(reply)}.`);
    return reply;
  };
  const need = <T>(value: T | undefined, what: string): T => (value === undefined ? fail(`the answer did not include ${what}.`) : value);
  const id = (): string => need(state.id, 'the request id');
  const as = (persona: string, method: string, path: string, body?: unknown): Promise<Reply> => http.call(persona, method, path, body);

  const poll = async <T>(what: string, read: () => Promise<T | undefined>): Promise<T> => {
    const deadline = Date.now() + waitMs;
    for (;;) {
      const value = await read();
      if (value !== undefined) return value;
      if (Date.now() > deadline) return fail(`${what} did not happen within ${Math.round(waitMs / 1000)} seconds.`);
      await sleep(250);
    }
  };

  const setSwitch = async (key: LocalControlId, value: string): Promise<void> => {
    const reply = expect(await as(SAM, 'PUT', '/api/local/controls', { switch: key, value }), 200, `Setting the ${key} switch to ${value}`);
    if (textAt(reply.body, 'switches', key) !== value) fail(`the ${key} switch did not change to ${value}.`);
    state.touched.add(key);
  };

  const versionOf = async (persona: string): Promise<number> => need(numberAt(expect(await as(persona, 'GET', `/api/submissions/${id()}`), 200, 'Reading the request').body, 'version'), 'the request version');
  const reviewOf = async (persona: string, domain: string): Promise<Json> => {
    const reply = expect(await as(persona, 'GET', `/api/submissions/${id()}/domains/${domain}`), 200, `Reading the ${domain} review`);
    return isObject(reply.body) ? reply.body : fail('the review was not readable.');
  };
  const reviewerFor = (domain: string): string => {
    const found = state.people.find((p) => p.roles.length === 1 && p.roles[0] === `domain:${domain}`);
    return found ? found.id : fail(`there is no person who reviews only ${domain}.`);
  };
  const doors = async (persona: string): Promise<Json> => {
    const reply = expect(await as(persona, 'GET', `/api/submissions/${id()}/doors`), 200, 'Reading the IT domain requirements');
    return isObject(reply.body) ? reply.body : fail('the IT domain requirements were not readable.');
  };
  const requirementOf = async (persona: string, requirementId: string): Promise<Json> => {
    const found = listAt(await doors(persona), 'requirements').find((r) => textAt(r, 'requirementId') === requirementId);
    return isObject(found) ? found : fail(`the request has no requirement "${requirementId}".`);
  };
  /** Staff answers to door questions, published at once. */
  const saveDoorAnswers = async (persona: string, requirementId: string, answers: Record<string, AnswerValue>): Promise<void> => {
    const overview = await doors(persona);
    const revs = isObject(at(overview, 'answerRevs')) ? (at(overview, 'answerRevs') as Record<string, number>) : {};
    const baseRevs = Object.fromEntries(Object.keys(answers).map((q) => [q, revs[q] ?? 0]));
    expect(await as(persona, 'PATCH', `/api/submissions/${id()}/doors/answers`, { requirementId, answers, baseRevs, commit: true }), 200, `Saving the answers of ${requirementId}`);
  };
  const definition = (): Pick<Definition, 'views' | 'questions'> => need(state.definition, 'the question set');
  const transition = async (persona: string, transitionId: string, extra: Json = {}): Promise<Reply> =>
    as(persona, 'POST', `/api/submissions/${id()}/transitions`, { transitionId, expectedVersion: await versionOf(persona), ...extra });

  /** The analyst confirms what was carried forward into a round, except the answers she gives herself. */
  const confirmCarried = async (viewId: string, keep: readonly string[]): Promise<string[]> => {
    const view = expect(await as(BEA, 'GET', `/api/submissions/${id()}/workspace`), 200, 'Reading the analyst workspace').body;
    const ids = listAt(view, 'carried')
      .filter((c) => textAt(c, 'viewId') === viewId && textAt(c, 'status') === 'suggested')
      .map((c) => textAt(c, 'targetId'))
      .filter((t): t is string => t !== undefined && !keep.includes(t));
    if (ids.length > 0) expect(await as(BEA, 'POST', `/api/submissions/${id()}/carried/confirm`, { viewId, questionIds: ids, expectedVersion: await versionOf(BEA) }), 200, `Confirming the carried values of ${viewId}`);
    return ids;
  };
  const answerRound = async (viewId: string, over: Record<string, AnswerValue>, carried: string[]): Promise<void> => {
    const answers = syntheticAnswers(definition(), viewId, over, carried);
    expect(await as(BEA, 'PATCH', `/api/submissions/${id()}/answers`, { viewId, answers, commit: true, expectedVersion: await versionOf(BEA) }), 200, `Saving ${viewId}`);
  };

  const uploadAs = async (persona: string, file: { filename: string; contentType: string; bytes: Uint8Array; documentKindId?: string }): Promise<string> => {
    const started = expect(
      await as(persona, 'POST', `/api/submissions/${id()}/attachments`, { filename: file.filename, contentType: file.contentType, size: file.bytes.length, ...(file.documentKindId !== undefined ? { documentKindId: file.documentKindId } : {}) }),
      201,
      'Asking for a place to upload the file',
    );
    const attachmentId = need(textAt(started.body, 'attachment', 'id'), 'the file id');
    const url = need(textAt(started.body, 'upload', 'url'), 'the signed upload address');
    const headers = at(started.body, 'upload', 'headers');
    const put = await http.call(null, 'PUT', url, undefined, { bytes: file.bytes, headers: isObject(headers) ? (headers as Record<string, string>) : {} });
    if (put.status < 200 || put.status > 299) fail(`sending the file bytes to the signed address answered ${sayError(put)}.`);
    expect(await as(persona, 'POST', `/api/submissions/${id()}/attachments/${attachmentId}/complete`), 200, 'Finishing the upload');
    return attachmentId;
  };
  const fileStatus = async (persona: string, attachmentId: string): Promise<string | undefined> => {
    const list = expect(await as(persona, 'GET', `/api/submissions/${id()}/attachments`), 200, 'Listing the files').body;
    return textAt(listAt(list, 'items').find((f) => textAt(f, 'id') === attachmentId), 'status');
  };
  const waitForCheck = (persona: string, attachmentId: string, want: 'clean' | 'infected'): Promise<void> =>
    poll(`The virus check marking the file ${want}`, async () => {
      const status = await fileStatus(persona, attachmentId);
      if (status === 'clean' || status === 'infected') return status === want ? true : fail(`the file ended "${status}" instead of "${want}".`);
      return undefined;
    }).then(() => undefined);

  // ── the steps ──
  const steps: Step[] = [];
  const step = (name: string, run: () => Promise<string | void>): void => void steps.push({ name, run });

  step('Nobody who has not chosen a person gets in (401)', async () => {
    expect(await http.call(null, 'GET', '/api/me'), 401, 'Asking who I am with no person chosen');
    expect(await http.call('nobody-at-all', 'GET', '/api/me'), 401, 'Asking who I am as a person who does not exist');
    expect(await http.call(null, 'GET', '/api/submissions'), 401, 'Listing requests with no person chosen');
    const people = expect(await http.call(null, 'GET', '/api/local/personas'), 200, 'Listing the people').body;
    state.people = listAt(people, 'items').flatMap((p) => {
      const pid = textAt(p, 'id');
      const roles = listAt(p, 'roles').filter((r): r is string => typeof r === 'string');
      return pid !== undefined ? [{ id: pid, roles }] : [];
    });
    for (const who of [SAM, JAMIE, BEA]) {
      const me = expect(await as(who, 'GET', '/api/me'), 200, `Asking who ${who} is`).body;
      state.oids[who] = need(textAt(me, 'oid'), `${who}'s id`);
    }
    const types = listAt(expect(await as(SAM, 'GET', '/api/types'), 200, 'Listing request types').body, 'items');
    if (!types.some((t) => textAt(t, 'id') === 'innovation' && at(t, 'startable') === true)) fail('Innovation cannot be started.');
  });

  step('The test switches are read, and set so the checks behave the same every time', async () => {
    const reply = expect(await as(SAM, 'GET', '/api/local/controls'), 200, 'Reading the test switches');
    state.original = need(at(reply.body, 'switches') as LocalControlSwitches | undefined, 'the switches');
    if (state.original.uploads !== 'available') await setSwitch('uploads', 'available');
    if (state.original.virusCheck !== 'normal') await setSwitch('virusCheck', 'normal');
  });

  step('Sam starts a new Innovation request', async () => {
    const reply = expect(await as(SAM, 'POST', '/api/submissions', { typeId: 'innovation' }), 201, 'Starting a request');
    state.id = need(textAt(reply.body, 'view', 'id'), 'the request id');
    const defVersion = need(numberAt(reply.body, 'definitionVersion'), 'the question set version');
    const def = expect(await as(BEA, 'GET', `/api/types/innovation/definitions/${defVersion}`), 200, 'Reading the question set').body;
    state.definition = need(at(def, 'definition') as Pick<Definition, 'views' | 'questions'> | undefined, 'the question set');
    if (!LOCAL_CONTROL_VALUES.ai.includes('unavailable')) fail('this build has no Unavailable AI switch.');
  });

  step('With AI switched to Unavailable, an AI job ends as unavailable, without any outside call', async () => {
    await setSwitch('ai', 'unavailable');
    const started = expect(
      await as(SAM, 'POST', `/api/submissions/${id()}/ai-jobs`, { task: 'prefill', narrative: 'A made-up idea for a smoke test: a small page that lists the open meeting rooms.' }),
      202,
      'Asking for AI suggestions',
    );
    const jobId = need(textAt(started.body, 'jobId'), 'the job id');
    const job = await poll('The AI job ending', async () => {
      const read = expect(await as(SAM, 'GET', `/api/submissions/${id()}/ai-jobs/${jobId}`), 200, 'Reading the AI job').body;
      const status = textAt(read, 'status');
      return status === 'failed' || status === 'succeeded' ? read : undefined;
    });
    if (textAt(job, 'status') !== 'failed' || textAt(job, 'errorCode') !== 'unavailable') fail(`the AI job ended "${textAt(job, 'status')}" with code "${textAt(job, 'errorCode')}" instead of failed and unavailable.`);
  });

  step('While AI is unavailable, Sam answers round 1 by hand and the save works', async () => {
    const answers: Record<string, AnswerValue> = {
      'basics.title': title,
      'strat.problem': 'A made-up problem written by the smoke test.',
      'basics.description': 'A made-up description written by the smoke test.',
      'basics.beneficiaries': 'Staff and visitors in the outpatient clinics.',
      'strat.sponsor': sampleSponsorAnswer('morgan-ellis'),
      'basics.usesAI': false,
      'basics.involvesPHI': false,
    };
    expect(await as(SAM, 'PATCH', `/api/submissions/${id()}/answers`, { viewId: 'round1', answers, expectedVersion: await versionOf(SAM) }), 200, 'Saving round 1');
    if (state.original && state.original.ai !== 'unavailable') await setSwitch('ai', state.original.ai);
    else if (!state.original) await setSwitch('ai', 'normal');
  });

  step('Sam sends the request and gets a reference number', async () => {
    expect(await transition(SAM, 'submit'), 200, 'Sending the request');
    const read = expect(await as(SAM, 'GET', `/api/submissions/${id()}`), 200, 'Reading the sent request').body;
    const reference = textAt(read, 'view', 'reference');
    if (reference === undefined || !/^INN-/.test(reference)) return fail(`the request has no INN- reference number (it says ${JSON.stringify(reference)}).`);
    state.reference = reference;
    if (textAt(read, 'view', 'stage', 'id') !== 'triage') fail(`the request is in "${textAt(read, 'view', 'stage', 'id')}" instead of triage.`);
  });

  step("Jamie, another submitter, is refused Sam's request (403)", async () => {
    expect(await as(JAMIE, 'GET', `/api/submissions/${id()}`), 403, "Opening Sam's request as Jamie");
    expect(await as(JAMIE, 'PATCH', `/api/submissions/${id()}/answers`, { viewId: 'round1', answers: { 'basics.title': 'Changed by Jamie' }, expectedVersion: 2 }), 403, "Changing Sam's request as Jamie");
  });

  step('Bea takes the request, confirms the carried values and answers round 2 with the routing facts', async () => {
    expect(await as(BEA, 'PUT', `/api/submissions/${id()}/assignee`, { oid: need(state.oids[BEA], "Bea's id"), expectedVersion: await versionOf(BEA) }), 200, 'Assigning the request to Bea');
    const carried = await confirmCarried('round2', Object.keys(FACTS));
    await answerRound('round2', FACTS, carried);
    expect(await transition(BEA, 'startAssessment'), 200, 'Starting the assessment');
  });

  step('Bea answers round 3, decides Innovation, confirms the routing and sends it to the IT domains', async () => {
    const carried = await confirmCarried('round3', []);
    await answerRound('round3', {}, carried);
    expect(await as(BEA, 'PUT', `/api/submissions/${id()}/routing/innovation`, { kind: 'manual', routed: false, reason: 'A service improvement, not a new product.', expectedVersion: await versionOf(BEA) }), 200, 'Deciding Innovation');
    expect(await as(BEA, 'POST', `/api/submissions/${id()}/routing/confirm`, { expectedVersion: await versionOf(BEA) }), 200, 'Confirming the routing');
    expect(await transition(BEA, 'sendToDomains'), 200, 'Sending to the IT domains');
    const read = expect(await as(BEA, 'GET', `/api/submissions/${id()}`), 200, 'Reading the request').body;
    state.routed = listAt(read, 'submission', 'domainReviews').map((r) => textAt(r, 'domain')).filter((d): d is string => d !== undefined);
    for (const needed of ['data', 'security']) if (!state.routed.includes(needed)) fail(`the ${needed} domain was not routed (routed: ${state.routed.join(', ') || 'none'}).`);
  });

  step('The Data sign-off is refused until the EDW questions are answered, then Data answers them', async () => {
    const data = reviewerFor('data');
    const refused = expect(await as(data, 'POST', `/api/submissions/${id()}/domains/data/sign-off`, { comment: 'Too early.', expectedVersion: need(numberAt(await reviewOf(data, 'data'), 'version'), 'the review version') }), 409, 'Signing off Data before the EDW questions are answered');
    if (!/EDW intake questions/.test(sayError(refused))) fail(`the refusal did not name the EDW intake questions: ${sayError(refused)}`);
    await saveDoorAnswers(data, 'data.edwIntake', {
      'door.customerLocation': 'internal',
      'door.needsData': false,
      'door.dataPurpose': { selected: ['report'] },
      'door.deliverInEpic': false,
      'door.realTime': false,
      'door.researchOrGrant': false,
      'door.thirdPartySharing': false,
    });
    const edw = await requirementOf(data, 'data.edwIntake');
    if (at(edw, 'complete') !== true) fail(`the EDW questions are still not complete after they were answered (state: ${textAt(edw, 'state')}).`);
  });

  step('Security sets the Inherent Risk Questionnaire to Completed', async () => {
    const security = reviewerFor('security');
    const irq = await requirementOf(security, 'security.irq');
    expect(
      await as(security, 'PUT', `/api/submissions/${id()}/doors/requirements/security.irq/external-form`, { statusId: 'completed', reference: 'SMOKE-0001', expectedVersion: need(numberAt(irq, 'version'), 'the requirement version') }),
      200,
      'Setting the questionnaire to Completed',
    );
    if (at(await requirementOf(security, 'security.irq'), 'complete') !== true) fail('the questionnaire does not count as complete after it was set to Completed.');
  });

  step('Security uploads a HECVAT through the signed address and waits for it to be checked clean', async () => {
    const security = reviewerFor('security');
    const attachmentId = await uploadAs(security, { filename: 'smoke-hecvat.xlsx', contentType: XLSX, bytes: await buildSampleHecvat(), documentKindId: 'hecvat' });
    await waitForCheck(security, attachmentId, 'clean');
  });

  step('With "Block the next upload" on, the next upload ends blocked (infected)', async () => {
    const security = reviewerFor('security');
    await setSwitch('virusCheck', 'blockNext');
    const attachmentId = await uploadAs(security, { filename: 'smoke-note.txt', contentType: 'text/plain', bytes: new TextEncoder().encode('A made-up note from the smoke test.') });
    await waitForCheck(security, attachmentId, 'infected');
    await setSwitch('virusCheck', state.original?.virusCheck ?? 'normal');
  });

  step('Every routed domain signs off', async () => {
    for (const domain of state.routed) {
      const who = reviewerFor(domain);
      const review = await reviewOf(who, domain);
      expect(await as(who, 'POST', `/api/submissions/${id()}/domains/${domain}/sign-off`, { comment: 'Looks fine from a smoke test point of view.', expectedVersion: need(numberAt(review, 'version'), 'the review version') }), 200, `Signing off ${domain}`);
    }
  });

  step('Sending to governance is refused naming the HECVAT, then Security records its result', async () => {
    const refused = expect(await transition(BEA, 'toGovernance', { governanceBodyId: 'eac' }), 409, 'Sending to governance before the HECVAT result is recorded');
    if (!/HECVAT/.test(sayError(refused))) fail(`the refusal did not name the HECVAT: ${sayError(refused)}`);
    const outcome = definition().questions.find((q) => q.id === 'door.hecvatOutcome');
    const option = need(outcome?.options?.[0]?.id, 'the first HECVAT outcome option');
    await saveDoorAnswers(reviewerFor('security'), 'security.hecvat', { 'door.hecvatOutcome': option, 'door.hecvatNotes': 'A made-up note from the smoke test.' });
    if (at(await requirementOf(reviewerFor('security'), 'security.hecvat'), 'complete') !== true) fail('the HECVAT does not count as complete after its file and result are recorded.');
  });

  step('Security signs off again if the new answer made its sign-off out of date', async () => {
    const security = reviewerFor('security');
    const review = await reviewOf(security, 'security');
    if (textAt(review, 'status') === 'signedOff') return 'the sign-off was still current';
    expect(await as(security, 'POST', `/api/submissions/${id()}/domains/security/sign-off`, { comment: 'Signed again after the HECVAT result.', expectedVersion: need(numberAt(review, 'version'), 'the review version') }), 200, 'Signing off Security again');
    return `the sign-off was "${textAt(review, 'status')}", so it was signed again`;
  });

  step('Bea sends the request to governance', async () => {
    expect(await transition(BEA, 'toGovernance', { governanceBodyId: 'eac' }), 200, 'Sending to governance');
  });

  step('Bea records "Approved with conditions"', async () => {
    const answers = { 'gov.decision': 'approvedWithConditions', 'gov.conditions': 'Made-up conditions from the smoke test: start small and report back.', 'gov.date': clock().toISOString().slice(0, 10) };
    expect(await as(BEA, 'PATCH', `/api/submissions/${id()}/answers`, { viewId: 'governanceDecision', answers, expectedVersion: await versionOf(BEA) }), 200, 'Saving the decision');
    expect(await transition(BEA, 'recordDecision'), 200, 'Recording the decision');
  });

  step('Sam reads the decision on his request', async () => {
    const read = expect(await as(SAM, 'GET', `/api/submissions/${id()}`), 200, 'Reading the decided request').body;
    if (textAt(read, 'view', 'stage', 'id') !== 'decided') fail(`the request is in "${textAt(read, 'view', 'stage', 'id')}" instead of decided.`);
    const said = textAt(read, 'view', 'decision', 'answers', 'gov.decision');
    if (said !== 'approvedWithConditions') fail(`Sam reads the decision as ${JSON.stringify(said)} instead of "approvedWithConditions".`);
    if ((textAt(read, 'view', 'decision', 'answers', 'gov.conditions') ?? '') === '') fail('Sam does not read the conditions of the decision.');
  });

  // ── run them, then put every switch back ──
  let passed = 0;
  let failure: unknown;
  try {
    for (const s of steps) {
      stepName = s.name;
      const note = await s.run();
      passed += 1;
      log(`ok   ${s.name}${typeof note === 'string' ? ` (${note})` : ''}`);
    }
  } catch (error) {
    failure = error instanceof SmokeFailure ? error : new SmokeFailure(stepName, error instanceof Error ? error.message : 'something unexpected went wrong');
    log(`FAIL ${stepName}`);
  }

  const notRestored: string[] = [];
  if (state.original) {
    for (const key of state.touched) {
      try {
        const now = await http.call(SAM, 'GET', '/api/local/controls');
        if (textAt(now.body, 'switches', key) !== state.original[key]) await http.call(SAM, 'PUT', '/api/local/controls', { switch: key, value: state.original[key] }).then((r) => (r.status === 200 ? undefined : Promise.reject(new Error(sayError(r)))));
      } catch {
        notRestored.push(key);
      }
    }
  } else if (state.touched.size > 0) {
    notRestored.push(...state.touched);
  }
  const report: SmokeReport = { passed, total: steps.length, durationMs: Date.now() - started, title, ...(state.id !== undefined ? { submissionId: state.id } : {}), ...(state.reference !== undefined ? { reference: state.reference } : {}), notRestored };
  if (failure) throw Object.assign(failure as Error, { report });
  if (notRestored.length > 0) throw new SmokeFailure('Putting the test switches back', `these could not be put back: ${notRestored.join(', ')}.`);
  log(`Smoke test passed: ${word(passed, 'step', 'steps')} in ${(report.durationMs / 1000).toFixed(1)} s. Added one request "${title}"${state.reference ? ` (${state.reference})` : ''}.`);
  return report;
}

