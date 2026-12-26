/**
 * The reply as one form (S29): the questions asked again (saved to `round1`), the follow-ups the analyst sent and the reply itself (saved to
 * `infoResponse`), in that order, on one page. The renderer needs one view to show them together, so this makes one for the page only; the
 * server never sees it. Which form each question is saved to is `formOf` (the `viewIdOf` of autosave).
 */
import type { SubmitterView } from '@intake/shared/policy/project';
import type { AnswerValue, Question, QuestionId, View } from '@intake/shared/definitions/types';
import { isFollowUpId } from '@intake/shared/engine/answers/index';
import { INFO_RESPONSE_VIEW_ID } from '@intake/shared/definitions/seed/index';
import { extrasOf, type AtOpen } from './replyPlan.ts';
import { formatAnswer } from '../../components/fields/registry.ts';
import { withFollowUps } from '../../components/submission/followUps.ts';
import type { FormDefinition } from '../../components/renderer/types.ts';

export const ASKED_VIEW_ID = 'round1';
export const REPLY_VIEW_ID = 'reply';
export const REPLY_QUESTION_ID = 'info.response';

type Info = NonNullable<SubmitterView['infoRequest']>;

/** The form a question is saved to: the reply and the follow-ups to `infoResponse`, any other to `round1` (autosave's own `viewId`). */
export const formOf = (id: QuestionId): string | undefined => (id === REPLY_QUESTION_ID || isFollowUpId(id) ? INFO_RESPONSE_VIEW_ID : undefined);

/** The old answer as written, or its start with "…" when it is long (the whole of it stands in the box). */
const shortened = (text: string, most = 120): string => (text.length <= most ? text : `${text.slice(0, most).trimEnd()}…`);

/** What each question asked again was answered before, in words, taken once when the page opens: it is not rewritten while the person types. */
export function answeredBefore(base: FormDefinition, info: Info, answers: Readonly<Record<QuestionId, AnswerValue | undefined>>): Record<QuestionId, string> {
  const out: Record<QuestionId, string> = {};
  for (const id of info.askedQuestionIds) {
    const q = base.questions.find((x) => x.id === id);
    const text = q && answers[id] !== undefined && answers[id] !== null ? formatAnswer(q, answers[id]).trim() : '';
    if (text) out[id] = text;
  }
  return out;
}

export interface ReplyForm {
  definition: FormDefinition;
  /** The questions asked, the other round 1 questions the page may show, the follow-ups. */
  asked: QuestionId[];
  extras: QuestionId[];
  followUpIds: QuestionId[];
}

export function replyFormOf(base: FormDefinition, info: Info, before: Readonly<Record<QuestionId, string>>, open: AtOpen): ReplyForm {
  const withUps = withFollowUps(base, INFO_RESPONSE_VIEW_ID, info.followUps);
  const asked = info.askedQuestionIds.filter((id) => withUps.questions.some((q) => q.id === id));
  const followUpIds = info.followUps.map((f) => f.id).filter((id) => withUps.questions.some((q) => q.id === id));
  // The other questions of round 1 that the page may have to show (replyPlan): in the view so the renderer judges them as the server does.
  const extras = extrasOf(base, asked, open);
  const questionIds = [...asked, ...extras, ...followUpIds, REPLY_QUESTION_ID];
  const changed = (q: Question): Question => {
    if (q.id === REPLY_QUESTION_ID) return q;
    const was = before[q.id];
    return was === undefined
      ? q
      : { ...q, caption: [`You answered “${shortened(was)}”${/[.!?…]$/.test(shortened(was)) ? '' : '.'} Is that still right?`, q.caption].filter(Boolean).join(' ') };
  };
  const view: View = {
    id: REPLY_VIEW_ID,
    title: 'Your reply',
    questionIds,
    layout: { kind: 'sectioned', chunkSize: 99, outline: 'side', context: [], density: 'comfortable', aiEntry: 'none' },
  };
  return { definition: { ...withUps, questions: withUps.questions.map(changed), views: [...withUps.views, view] }, asked, extras, followUpIds };
}
