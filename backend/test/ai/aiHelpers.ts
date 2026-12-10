// Shared setup for the AI tests: a draft owned by Sam, a narrative with seeded marker strings, and the scripted model.
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { FakeLlmClient, narrativeOf } from '../fakes/llm/FakeLlmClient.ts';

/** Text that must never reach a log line or an error. */
export const NARRATIVE_MARKER = 'NARRMARKER-5d2c';
export const RESPONSE_MARKER = 'RESPMARKER-81fa';

export const NARRATIVE = [
  `Our nurses spend hours phoning patients after discharge ${NARRATIVE_MARKER}.`,
  'I would like automated text reminders the day before the visit.',
  'This would help discharged patients and the nursing staff who call them.',
  'Dr Pat Example would sponsor it. We do not expect to use AI. No patient data is stored.',
].join('\n');

/** Round 1 target order in the seed, narrative excluded: q1..q9 (D-54: each follow-up directly after its parent). */
export const Q = {
  title: 'q1',
  problem: 'q2',
  description: 'q3',
  beneficiaries: 'q4',
  sponsor: 'q5',
  usesAI: 'q6',
  aiPurpose: 'q7',
  involvesPHI: 'q8',
  phiDetail: 'q9',
} as const;
export const ID_OF: Record<string, string> = {
  q1: 'basics.title',
  q2: 'strat.problem',
  q3: 'basics.description',
  q4: 'basics.beneficiaries',
  q5: 'strat.sponsor',
  q6: 'basics.usesAI',
  q7: 'basics.aiPurpose',
  q8: 'basics.involvesPHI',
  q9: 'basics.phiDetail',
};

type Pick = { value: unknown; quote: string };
/** A full model answer: every key null unless given. */
export const modelAnswer = (picks: Partial<Record<string, Pick>>): Record<string, Pick | null> =>
  Object.fromEntries(Object.keys(ID_OF).map((k) => [k, picks[k] ?? null]));

/** A good model that answers three questions from the narrative, quoting it. */
export const goodResponse = (): unknown =>
  modelAnswer({
    [Q.title]: { value: 'Automated discharge reminders', quote: 'automated text reminders the day before the visit' },
    [Q.beneficiaries]: { value: 'Discharged patients and nursing staff', quote: 'discharged patients and the nursing staff who call them' },
    [Q.sponsor]: { value: 'Pat Example', quote: 'Dr Pat Example would sponsor it' },
    [Q.usesAI]: { value: false, quote: 'We do not expect to use AI' },
  });

/** A description that also says what the AI would do and what patient information it would use. */
export const NARRATIVE_WITH_AI = [
  NARRATIVE,
  'We would use AI to pick the best reminder time for each patient.',
  'It would read appointment dates and clinic names, and only the clinic schedulers would see them.',
].join('\n');

export interface AiWorld {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
  llm: FakeLlmClient;
  id: string;
}

export async function aiWorld(llm?: LlmClient, opts: { respond?: (r: LlmRequest, n: number) => unknown } = {}): Promise<AiWorld & { fake: FakeLlmClient }> {
  const fake = new FakeLlmClient(opts.respond ?? goodResponse);
  const rt = await buildTestDeps({ people: PEOPLE, llm: llm ?? fake });
  const call = apiFor(rt.deps);
  const created = await call('submissions.create', 'sam', { body: { typeId: 'innovation' } });
  return { rt, call, llm: fake, fake, id: created.body.view.id as string };
}

export { narrativeOf };
