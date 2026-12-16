// The AI layer of "check before Send" (ARCH-ai-assistance 2.2, IR-A16): the prefill task reads the requester's own description and,
// for each routing question the requester answered with an option that REMOVES a domain, keeps the model's answer only when it is
// grounded (a quote found word for word in one of the requester's text answers), not instruction-shaped, and would ADD a domain.
// A check is a prompt to look, never an answer; nothing here writes an answer, and the wording the requester reads is a template.
import type { AnswerValue, AiTaskConfig, Definition, Question } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { answerOptionId, descriptionHash, descriptionTexts, removingOptions, type AiCheckItem } from '@intake/shared/engine/checks/index';
import { LlmError } from '@intake/shared/ports/errors';
import type { AiSuggestion } from '@intake/shared/ports/ai';
import type { AiDropReason } from '@intake/shared/ports/index';
import { fromModelValue, type QuestionKey } from '../jsonSchema.ts';
import { quoteIsIn } from '../quotes.ts';
import { NARRATIVE_QUESTION_ID, isInstructionShaped, type PrefillDrop } from './prefill.ts';

/** Sent as the prompt version of a checks run (the prompt is the prefill one over fewer questions). */
export const CHECKS_PROMPT_VERSION = 'prefill-checks@1';

/** Longest quote kept (characters), as for a prefill quote. */
const MAX_QUOTE_LENGTH = 400;

/** What the job stores for one check. No `value` key: the prefill suggestion list never mistakes it for a suggestion. */
export type AiCheckPayload = AiCheckItem & { kind: 'check' };

export const isAiCheckPayload = (p: unknown): p is AiCheckPayload =>
  typeof p === 'object' && p !== null && (p as { kind?: unknown }).kind === 'check' && typeof (p as AiCheckPayload).questionId === 'string' && typeof (p as AiCheckPayload).quote === 'string' && typeof (p as AiCheckPayload).descriptionHash === 'string';

/** The live AI checks among a request's stored suggestions (the latest run; replaced ones are skipped). */
export const storedAiChecks = (suggestions: readonly AiSuggestion[]): AiCheckPayload[] =>
  suggestions.filter((s) => s.task === 'prefill' && s.supersededByJobId === undefined && isAiCheckPayload(s.payload)).map((s) => s.payload as AiCheckPayload);

/** True when the task's config asks for checks and no suggestions. */
export const isChecksTask = (config: Pick<AiTaskConfig, 'output'> | undefined): boolean => config?.output === 'checks';

/**
 * The questions worth asking the model: routing questions (the definition says which options remove a domain, `ai.negativeOptions`)
 * that are shown and that the requester answered with one of those options. Anything else cannot produce a check.
 */
export function checkTargets(def: Pick<Definition, 'questions' | 'views'>, config: Pick<AiTaskConfig, 'targetViewId'>, answers: Readonly<Record<string, AnswerValue | undefined>>): Question[] {
  const view = def.views.find((v) => v.id === config.targetViewId);
  if (!view) return [];
  const clean: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(answers)) if (v !== undefined && v !== null) clean[k] = v;
  const effective = effectiveAnswers(def, clean);
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  return view.questionIds
    .filter((id) => id !== NARRATIVE_QUESTION_ID)
    .flatMap((id) => {
      const q = byId.get(id);
      if (!q || (q.ai?.negativeOptions ?? []).length === 0) return [];
      const now = answerOptionId(q, effective[q.id]);
      return now !== undefined && removingOptions(q).includes(now) ? [q] : [];
    });
}

/** The text the model reads: the requester's own text answers, one after another. */
export const checkNarrative = (blocks: readonly { text: string }[]): string => blocks.map((b) => b.text).join('\n\n');

const drop = (reason: AiDropReason, questionId?: string): PrefillDrop => ({ reason, ...(questionId !== undefined ? { questionId } : {}) });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Turns the model's reply into checks. For each asked question: null, an agreeing answer, Unsure, or an answer that would remove a
 * domain gives nothing (not a drop). An answer of the wrong shape or value, a quote that is not word for word in ONE of the
 * requester's text answers (or is too long), or an instruction-shaped quote is dropped and counted. Only a grounded answer that
 * ADDS a domain becomes a check.
 */
export function interpretChecks(
  json: unknown,
  keys: readonly QuestionKey[],
  def: Pick<Definition, 'questions'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
): { items: AiCheckPayload[]; drops: PrefillDrop[] } {
  if (!isObj(json)) throw new LlmError('invalid_output');
  const known = new Set(keys.map((k) => k.key));
  const drops: PrefillDrop[] = Object.keys(json).filter((k) => !known.has(k)).map(() => drop('unknownKey'));
  const blocks = descriptionTexts(def, answers);
  const hash = descriptionHash(def, answers);
  const clean: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(answers)) if (v !== undefined && v !== null) clean[k] = v;
  const effective = effectiveAnswers(def, clean);
  const items: AiCheckPayload[] = [];
  for (const { key, question } of keys) {
    const entry = json[key];
    if (entry === null || entry === undefined) continue;
    if (!isObj(entry) || typeof entry['quote'] !== 'string') {
      drops.push(drop('shape', question.id));
      continue;
    }
    const value = fromModelValue(question, entry['value']);
    const suggested = value.ok ? answerOptionId(question, value.value) : undefined;
    if (suggested === undefined) {
      drops.push(drop('value', question.id));
      continue;
    }
    const quote = entry['quote'].trim();
    const source = quote.length > MAX_QUOTE_LENGTH ? undefined : blocks.find((b) => quoteIsIn(quote, b.text));
    if (!source) {
      drops.push(drop('quote', question.id));
      continue;
    }
    if (isInstructionShaped(quote, source.text)) {
      drops.push(drop('instructionShaped', question.id));
      continue;
    }
    const answer = answerOptionId(question, effective[question.id]);
    const removing = removingOptions(question);
    // Agreeing, Unsure, or an answer that removes a domain: no check. The AI points only toward adding a domain (D-74).
    if (answer === undefined || !removing.includes(answer) || suggested === answer || suggested === 'unsure' || removing.includes(suggested)) continue;
    items.push({ kind: 'check', questionId: question.id, answer, suggested, quote, sourceQuestionId: source.questionId, descriptionHash: hash });
  }
  return { items, drops };
}
