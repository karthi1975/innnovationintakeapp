// The input hash: an unchanged request need not be evaluated again (ARCH-ai-routing-adds 3.6). Pure, browser and Node agree.
import type { AnswerValue, DomainId, QuestionId } from '../../definitions/types.ts';
import { sha256Hex } from '../answers/hash.ts';
import { canonical } from '../answers/value.ts';

export interface RoutingAddsHashInput {
  promptVersion: string;
  modelSetting: string;
  candidateDomains: readonly DomainId[];
  criteria: readonly { id: string; text: string }[];
  /** The routing answers the prompt reads (shown questions only; Unsure as its option id). */
  routingAnswers: readonly { questionId: QuestionId; value: AnswerValue }[];
  /** The request text lines, in prompt order. */
  requestLines: readonly { label: string; text: string }[];
  keptCheckQuestionIds: readonly QuestionId[];
}

const byKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** SHA-256 hex over canonical JSON. Unordered inputs are sorted; request lines keep their order. */
export function routingAddsInputHash(input: RoutingAddsHashInput): string {
  return sha256Hex(
    canonical({
      promptVersion: input.promptVersion,
      modelSetting: input.modelSetting,
      candidateDomains: [...input.candidateDomains].sort(byKey),
      criteria: [...input.criteria].map((c) => ({ id: c.id, text: c.text })).sort((a, b) => byKey(a.id, b.id)),
      routingAnswers: [...input.routingAnswers].map((a) => ({ questionId: a.questionId, value: a.value })).sort((a, b) => byKey(a.questionId, b.questionId)),
      requestLines: input.requestLines.map((l) => ({ label: l.label, text: l.text })),
      keptCheckQuestionIds: [...input.keptCheckQuestionIds].sort(byKey),
    }),
  );
}
