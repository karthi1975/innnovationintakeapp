/**
 * The sentence under "Record decision": what pressing it records, who reads it and who can reopen it. It is built from the answers that are
 * sent and from the workflow's own description of the steps, never written by hand beside them, so it is true.
 */
import type { AnswerValue, Role, Transition } from '@intake/shared/definitions/types';
import { COORDINATOR_LABEL, intakeRoleLabel } from '@intake/shared/policy/roleLabel';
import { typedDayWords } from '../common/dates.ts';
import { isOutcome, viewQuestions, type DecisionDefinition } from './decisionForm.ts';

type Flow = Parameters<typeof intakeRoleLabel>[0];
/** The `ba` role by the name the request type gives it. */
const roleWords = (def: Partial<Flow>): Readonly<Record<string, string>> => ({
  admin: 'an admin',
  ba: def.workflow && intakeRoleLabel({ workflow: def.workflow }) === COORDINATOR_LABEL ? 'an intake coordinator' : 'a business analyst',
});

/** "Only an admin can reopen it." / "An admin or a business analyst can reopen it." Empty when the workflow has no such step. */
export function reopenWords(roles: readonly Role[], definition: Partial<Flow> = {}): string {
  if (roles.length === 0) return '';
  const names = roles.map((r) => roleWords(definition)[r] ?? 'someone with the right role');
  if (names.length === 1) return `Only ${names[0]} can reopen it.`;
  const sentence = `${names.join(' or ')} can reopen it.`;
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;
}

export interface RestateInput {
  definition: DecisionDefinition & Partial<Flow>;
  viewId: string;
  /** The answers that are sent (`answersToSend`). */
  answers: Readonly<Record<string, AnswerValue | null>>;
  transitions: readonly Transition[];
  submitterName: string;
}

const optionLabel = (options: readonly { id: string; label: string }[] | undefined, id: unknown): string =>
  options?.find((o) => o.id === id)?.label ?? (typeof id === 'string' ? id : '');

export function decisionSentence({ definition, viewId, answers, transitions, submitterName }: RestateInput): string {
  const questions = viewQuestions(definition, viewId);
  const outcomeQ = questions.find(isOutcome);
  const outcome = outcomeQ ? optionLabel(outcomeQ.options, answers[outcomeQ.id]) : '';
  if (outcome === '') return '';
  const bodyQ = questions.find((q) => q.id === 'gov.body');
  const dateQ = questions.find((q) => q.id === 'gov.date');
  const body = bodyQ ? optionLabel(bodyQ.options, answers[bodyQ.id]) : '';
  const rawDate = dateQ ? answers[dateQ.id] : undefined;
  const date = typeof rawDate === 'string' ? typedDayWords(rawDate, { year: 'always' }) : '';
  const named = new Set([outcomeQ?.id, bodyQ?.id, dateQ?.id]);
  const more = Object.entries(answers).filter(([id, v]) => !named.has(id) && v !== null).length;
  const where = [body === '' ? '' : ` by ${body}`, date === '' ? '' : `${body === '' ? '' : ','} ${date}`].join('');
  const extra = more > 0 ? `, with ${more} more ${more === 1 ? 'answer' : 'answers'}` : '';
  const record = transitions.find((t) => t.id === 'recordDecision');
  const reads = `${submitterName} ${record?.reasonVisibleToSubmitter === false ? 'does not read it.' : 'reads it at once.'}`;
  const reopen = reopenWords(transitions.find((t) => t.id === 'reopen')?.roles ?? [], definition);
  return [`Records “${outcome}”${where}${extra}.`, reads, reopen].filter((s) => s !== '').join(' ');
}
