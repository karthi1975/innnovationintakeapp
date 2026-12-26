/**
 * whatHappened: whether a step of the requester was taken, read from the request's own history: a NEW event of this step, after the ones known
 * when Send was pressed. The stage alone does not tell: a question asked again leaves it as it was, and a question withdrawn by the staff moves
 * it although nothing was sent. The stage only counts for a view whose history says nothing new.
 */
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import type { SubmitterView } from '@intake/shared/policy/project';
import { sameValue } from '@intake/shared/engine/answers/index';
import { formatAnswer } from '../fields/registry.ts';
import type { AskedAgain } from './sendPage.ts';
import type { UnsentWord } from './unsentWords.ts';

/** What was known when Send was pressed. */
export interface Pressed {
  stage: string;
  events: ReadonlySet<string>;
  askedAt: string | undefined;
}

export const pressedNow = (view: SubmitterView): Pressed => ({ stage: view.stage.id, events: new Set(view.history.map((e) => e.id)), askedAt: view.infoRequest?.at });

/** `sent`: it was taken; with `asked`, and the request is with the person again for a new question. */
export function whatHappened(view: SubmitterView, step: string, pressed: Pressed): { sent: boolean; asked?: AskedAgain } {
  const news = view.history.filter((e) => !pressed.events.has(e.id));
  const moved = view.stage.id !== pressed.stage;
  if (news.length === 0) return { sent: moved && view.stage.id !== 'withdrawn' };
  if (!news.some((e) => e.action === step)) return { sent: false };
  if (moved) return { sent: true };
  const info = view.infoRequest;
  return info && info.at !== pressed.askedAt ? { sent: true, asked: { who: info.askedBy, at: info.at } } : { sent: false };
}

/** The typed answers the server does not hold, in words. An answer that was only emptied has no words to copy. */
export function wordsNotSent(
  typed: Readonly<Record<string, { value: AnswerValue | null }>>,
  now: SubmitterView,
  questions: readonly { id: string; label: string; type: string }[],
): UnsentWord[] {
  return Object.entries(typed).flatMap(([questionId, { value }]) => {
    if (value === null || sameValue(now.answers[questionId]?.value, value)) return [];
    const q = questions.find((x) => x.id === questionId);
    const text = q ? formatAnswer(q as Question, value).trim() : typeof value === 'string' ? value.trim() : '';
    return text ? [{ questionId, label: q?.label ?? 'Your answer', text }] : [];
  });
}
