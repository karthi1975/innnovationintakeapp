// The approved-sponsor rule on the server (ARCH-approved-sponsors 3.2 to 3.4). One place turns a chosen sponsor id into
// the stored snapshot or a field message, and builds the facts the shared rule needs. Keyed on the field type
// `approvedSponsor`, never on a question id or a transition id.
import type { Capabilities } from '@intake/shared/api/me';
import type { AnswerValue, Definition, Question, QuestionId, Transition } from '@intake/shared/definitions/types';
import { sameValue, sponsorProblem, viewComplete, type SponsorFacts } from '@intake/shared/engine/answers/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { SponsorStore } from '@intake/shared/ports/sponsors';

/** What the rule reads beyond the submission ports. Both come from the handler deps; the local switch is read each call. */
export interface SponsorDeps {
  sponsors?: SponsorStore;
  capabilities?: { sponsorDirectoryForTesting?: Capabilities['sponsorDirectoryForTesting']; scoringAvailable?: boolean };
}

/** The sponsor parts of the handler deps, read off whatever deps the use-case was given (absent in a plain `SubmissionDeps`). */
export const sponsorDepsOf = (deps: object): SponsorDeps => deps as SponsorDeps;

const SPONSOR_TYPE = 'approvedSponsor';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const hasSponsorQuestion = (def: Pick<Definition, 'questions'>): boolean => def.questions.some((q) => q.type === SPONSOR_TYPE);

function storeOf(deps: SponsorDeps): SponsorStore {
  // Fail closed: a deployment that forgot to wire the list must not let the rule be skipped.
  if (deps.sponsors === undefined) throw new Error('This request type has an approved-sponsor question but the sponsor store is not available.');
  return deps.sponsors;
}

/**
 * The facts for judging answers now, or undefined when the definition has no approved-sponsor question
 * (nothing is read then, and every check behaves as it did before the list existed).
 */
export async function loadSponsorFacts(deps: SponsorDeps, def: Pick<Definition, 'questions'>): Promise<SponsorFacts | undefined> {
  if (!hasSponsorQuestion(def)) return undefined;
  const all = await storeOf(deps).list();
  return { activeIds: all.filter((s) => s.active).map((s) => s.id), directoryAllowed: deps.capabilities?.sponsorDirectoryForTesting === true };
}

export type SponsorResolution = { ok: true; value: AnswerValue } | { ok: false; message: string };

/**
 * One answer to an approved-sponsor question: an active sponsor id becomes the snapshot rebuilt from the record (anything
 * else the client sent is ignored); an unknown or inactive id, or no id outside the test directory mode, is a message.
 */
export async function resolveSponsorAnswer(deps: SponsorDeps, q: Pick<Question, 'type' | 'label'>, value: AnswerValue): Promise<SponsorResolution> {
  if (q.type !== SPONSOR_TYPE || !isObj(value)) return { ok: true, value };
  const id = value['sponsorId'];
  const record = typeof id === 'string' && id !== '' ? await storeOf(deps).get(id) : null;
  const facts: SponsorFacts = { activeIds: record?.active === true && typeof id === 'string' ? [id] : [], directoryAllowed: deps.capabilities?.sponsorDirectoryForTesting === true };
  const problem = sponsorProblem(q, value, facts);
  if (problem !== undefined) return { ok: false, message: problem };
  if (record === null || typeof id !== 'string') return { ok: true, value };
  return { ok: true, value: { sponsorId: record.id, displayName: record.name, mail: record.email, title: record.title, department: record.department } };
}

/**
 * The incoming answers with every approved-sponsor value resolved, and the field messages for those that cannot be used.
 * A value equal to what is already stored is left alone (the stored snapshot is the server's own), so editing another
 * answer on a draft whose sponsor was removed is not blocked; clearing is always allowed.
 */
export async function resolveSponsorAnswers(
  def: Pick<Definition, 'questions'>,
  incoming: ReadonlyArray<readonly [QuestionId, unknown]>,
  stored: Readonly<Record<QuestionId, AnswerValue | undefined>>,
  deps: SponsorDeps,
): Promise<{ entries: [QuestionId, unknown][]; errors: Record<QuestionId, string> }> {
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const entries: [QuestionId, unknown][] = [];
  const errors: Record<QuestionId, string> = {};
  for (const [q, v] of incoming) {
    const question = byId.get(q);
    if (question === undefined || question.type !== SPONSOR_TYPE || v === null || v === undefined || sameValue(stored[q], v as AnswerValue)) {
      entries.push([q, v]);
      continue;
    }
    const r = await resolveSponsorAnswer(deps, question, v as AnswerValue);
    if (r.ok) entries.push([q, r.value]);
    else {
      errors[q] = r.message;
      entries.push([q, v]);
    }
  }
  return { entries, errors };
}

/**
 * Reasons a step from a draft stage is blocked by a sponsor that is not on the list: the forms the step requires
 * complete are judged with the facts, and only the approved-sponsor problems are reported (the engine already
 * reports every other one). Other steps (replying to an analyst, staff steps) are never checked.
 */
export function sponsorBlockReasons(def: Definition, ws: Pick<WorkflowSubmission, 'stage' | 'answers'>, t: Pick<Transition, 'requires'>, facts: SponsorFacts | undefined): string[] {
  if (facts === undefined || def.workflow.stages.find((s) => s.id === ws.stage)?.kind !== 'draft') return [];
  const sponsorIds = new Set(def.questions.filter((q) => q.type === SPONSOR_TYPE).map((q) => q.id));
  const out: string[] = [];
  for (const r of t.requires) {
    if (!('viewComplete' in r) || !def.views.some((v) => v.id === r.viewComplete)) continue;
    for (const m of viewComplete(def, r.viewComplete, ws.answers, { sponsors: facts }).missing) {
      if (m.reason === 'invalid' && sponsorIds.has(m.questionId) && !out.includes(m.message)) out.push(m.message);
    }
  }
  return out;
}
