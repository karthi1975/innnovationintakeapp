// A world for the T23 staff tasks (domainScore, committeeSummary, followUps): the Innovation seed with real people, the scripted
// model, and helpers that put a request into the stage a task works in through the real routes. Everything is synthetic.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { PEOPLE_RV, signAll, toGovernance } from '../review/world.ts';
import { PEOPLE_WS, SpyTable, inAssessment, ok, readyForDomains, submitRequest, transition, versionOf, type World } from '../workspace/world.ts';

export { PEOPLE_RV, PEOPLE_WS, ok, versionOf };

/** Text that must never reach a log line. */
export const ANSWER_MARKER = 'ANSMARK-7c41';
export const MODEL_MARKER = 'MODELMARK-0b9e';

export interface StaffWorld extends World {
  fake: FakeLlmClient;
}

export async function makeStaffWorld(opts: { respond?: (r: LlmRequest, n: number) => unknown; llm?: LlmClient; table?: ItemTable } = {}): Promise<StaffWorld> {
  const fake = new FakeLlmClient(opts.respond ?? scriptedModel);
  const spy = new SpyTable(opts.table ?? new MemoryItemTable());
  const rt = await buildTestDeps({ people: PEOPLE_RV, table: spy, llm: opts.llm ?? fake });
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  return { rt, spy, call: apiFor(rt.deps), def, fake };
}

/** The "label: text" lines inside the `<answers>` block of a prompt. */
export function answerLines(request: LlmRequest): { label: string; text: string; line: string }[] {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const block = /<answers>\n([\s\S]*?)\n<\/answers>/.exec(user)?.[1] ?? '';
  return block
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((line) => {
      const at = line.indexOf(': ');
      return { label: line.slice(0, at), text: line.slice(at + 2), line };
    });
}

/** A short passage copied from the given line of the prompt's answers, so the server's quote check finds it. */
export const quoteOf = (request: LlmRequest, index: number, length = 30): string => {
  const lines = answerLines(request);
  return lines[Math.min(index, lines.length - 1)]!.text.slice(0, length);
};

/** The rubric criteria the sample rubric has, in order. */
export const CRITERIA = ['strategicFit', 'patientAndClinicalValue', 'financialViability', 'feasibilityAndRisk'] as const;

export const goodScore = (r: LlmRequest): unknown => ({
  criteria: [
    { id: 'strategicFit', score: 4, note: 'Fits a stated goal.', quote: quoteOf(r, 0) },
    { id: 'patientAndClinicalValue', score: 3, note: 'Some benefit is described.', quote: quoteOf(r, 1) },
    { id: 'financialViability', score: 2, note: 'Costs are thin.', quote: quoteOf(r, 2) },
  ],
  rationale: 'A reasonable fit with open questions about cost.',
});

export const goodSummary = (r: LlmRequest): unknown => ({
  summary: `The request asks for a small reminder service. It is needed because patients miss visits. Cost is not stated. ${MODEL_MARKER}`,
  quotes: [quoteOf(r, 0), quoteOf(r, 1)],
});

export const goodFollowUps = (r: LlmRequest): unknown => ({
  questions: [
    { label: 'Which clinics would use the service first?', help: 'Name the first clinics.', type: 'longText', options: [], rationale: 'The scope is unclear.', evidence: [{ quote: quoteOf(r, 0) }] },
    { label: 'Will the service need to store messages after they are sent?', help: '', type: 'yesNo', options: [], rationale: 'Retention changes the review.', evidence: [{ quote: quoteOf(r, 1) }] },
    { label: 'How will patients agree to receive messages?', help: 'Pick the closest.', type: 'singleChoice', options: ['At registration', 'At the visit', 'Not decided'], rationale: 'Consent is not described.', evidence: [{ quote: quoteOf(r, 2) }] },
  ],
});

/** Answers by task kind, so one scripted model serves a whole test. */
export const scriptedModel = (r: LlmRequest): unknown => (r.task === 'domainScore' ? goodScore(r) : r.task === 'committeeSummary' ? goodSummary(r) : goodFollowUps(r));

/** A submitted request in triage (the stage where follow-ups are first proposed). `over` replaces round 1 answers. */
export async function inTriage(w: StaffWorld, over: Record<string, AnswerValue> = {}): Promise<string> {
  return (await submitRequest(w, 'sam', over)).id;
}

/** A request in assessment (BA working on it). */
export const inAssessmentStage = (w: StaffWorld, over: Record<string, AnswerValue> = {}): Promise<string> => inAssessment(w, { round1: over });

/** A request in domain review, routed to Security and AI. `round1` replaces round 1 answers. */
export async function inDomainReview(w: StaffWorld, round1: Record<string, AnswerValue> = {}): Promise<string> {
  const id = await readyForDomains(w, { round1, facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10 } });
  ok(await transition(w, id, 'bea', 'sendToDomains'));
  return id;
}

/** A request in governance (every domain signed off). */
export async function inGovernance(w: StaffWorld, round1: Record<string, AnswerValue> = {}): Promise<string> {
  const id = await inDomainReview(w, round1);
  await signAll(w, id);
  ok(await toGovernance(w, id));
  return id;
}

export const run = async (w: StaffWorld): Promise<void> => w.rt.queue.idle();

/** Asks for a draft and waits for the job; returns the 202 response. */
export async function ask(w: StaffWorld, id: string, who: string, task: 'domainScore' | 'committeeSummary' | 'followUps', domain?: string): Promise<ApiResult> {
  const r = await w.call('ai.requestJob', who, { params: { id }, body: { task, ...(domain !== undefined ? { domain } : {}) } });
  await run(w);
  return r;
}

export async function suggestionsOf(w: StaffWorld, id: string, task: string) {
  return (await w.rt.deps.aiSuggestions.list(id)).filter((s) => s.task === task);
}

/** The stored review of a domain, with the score the reviewer confirmed (the port's type does not name it; the engine's does). */
export const reviewOf = async (w: StaffWorld, id: string, domain: string): Promise<DomainReviewState> =>
  (await w.rt.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === domain)! as unknown as DomainReviewState;

export { transition, signAll, toGovernance };
