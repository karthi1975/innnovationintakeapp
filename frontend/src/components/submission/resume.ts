/** Where a returning person should land in a `paged` view, and small answer helpers. */
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, isRequired, resolveVisibility } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { pagedChunks } from '../layouts/chunking.ts';

/** `SubmitterView.answers` as the plain map the renderer and the engines use. */
export function answersOf(view: Readonly<Record<QuestionId, { value: AnswerValue; provenance?: string | undefined }>>): Record<QuestionId, AnswerValue> {
  return Object.fromEntries(Object.entries(view).map(([id, a]) => [id, a.value]));
}

export interface ResumePoint {
  /** Page index; equal to `total` means the check-your-answers page. */
  page: number;
  total: number;
  atCheck: boolean;
  /** The first unanswered required question, in words (undefined at the check page). */
  questionLabel: string | undefined;
}

/**
 * The first page that still has a required question without an answer; the check page when none has.
 * An optional blank question does not hold the person back (it is on the way, never in the way).
 */
export function resumePoint(def: Pick<Definition, 'questions' | 'views' | 'sections'>, viewId: string, answers: AnswerMap): ResumePoint {
  const view = def.views.find((v) => v.id === viewId);
  if (!view || view.layout.kind !== 'paged') return { page: 0, total: 0, atCheck: false, questionLabel: undefined };
  const { visible, answers: effective } = resolveVisibility(def, answers);
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const questions = view.questionIds.map((id) => byId.get(id)).filter((q): q is NonNullable<typeof q> => q !== undefined && visible.has(q.id));
  const chunks = pagedChunks(questions, view.layout.chunkBy);
  for (let i = 0; i < chunks.length; i += 1) {
    const open = chunks[i]?.find((q) => !isAnswered(effective[q.id]) && isRequired(q, effective));
    if (open) return { page: i, total: chunks.length, atCheck: false, questionLabel: open.label };
  }
  return { page: chunks.length, total: chunks.length, atCheck: true, questionLabel: undefined };
}

/** The page a given question is on in a `paged` view (0 when it is not there). Used by "look again at" links. */
export function pageOfQuestion(def: Pick<Definition, 'questions' | 'views'>, viewId: string, answers: AnswerMap, questionId: QuestionId): number {
  const view = def.views.find((v) => v.id === viewId);
  if (!view || view.layout.kind !== 'paged') return 0;
  const { visible } = resolveVisibility(def, answers);
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const chunks = pagedChunks(
    view.questionIds.map((id) => byId.get(id)).filter((q): q is NonNullable<typeof q> => q !== undefined && visible.has(q.id)),
    view.layout.chunkBy,
  );
  return Math.max(
    0,
    chunks.findIndex((c) => c.some((q) => q.id === questionId)),
  );
}

/**
 * How many required questions that show are still unanswered in a view: "4 questions left" on Home. Counts what `resumePoint` would stop at,
 * all of them, so the two always agree (the count is 0 exactly when `resumePoint` says the check page).
 */
export function requiredLeft(def: Pick<Definition, 'questions' | 'views' | 'sections'>, viewId: string, answers: AnswerMap): number {
  const view = def.views.find((v) => v.id === viewId);
  if (!view || view.layout.kind !== 'paged') return 0;
  const { visible, answers: effective } = resolveVisibility(def, answers);
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  return view.questionIds.filter((id) => {
    const q = byId.get(id);
    return q !== undefined && visible.has(q.id) && !isAnswered(effective[q.id]) && isRequired(q, effective);
  }).length;
}
