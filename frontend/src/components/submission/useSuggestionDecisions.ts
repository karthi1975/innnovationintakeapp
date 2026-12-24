/**
 * useSuggestionDecisions: what a person does with AI suggestions on a form, shared by the one-question-at-a-time
 * form and the one-screen AI page (AI-1, AI-2, D-53). It joins the suggestions the server has to the answers the
 * autosave holds, and never writes an answer without the person's action:
 *
 *  - `Use` records the decision and the answer (WOULD_OVERWRITE asks "Replace your answer?" first) and moves the
 *    cursor to the answer, because the card it was on is gone;
 *  - `Edit` puts the suggestion in the box (asking "Replace your answer?" first when a different answer is there);
 *    the edit is recorded once the person's text is saved;
 *  - `Dismiss` records that the person chose their own;
 *  - `acceptAll` decides every pending suggestion in one step; an answer the person typed is never replaced.
 *  - Words typed in a question while its decision is on its way stay; they are saved over the suggestion.
 *    It moves nothing: the page says what it did in one sentence (`acceptAllResult`), which is where focus goes.
 *
 * Suggestions for a question that is hidden are neither shown nor counted: they appear when the question does.
 */
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import type { SkipReason } from '@intake/shared/api/ai';
import { isAnswered, isQuestionVisible, sameValue } from '@intake/shared/engine/answers/index';
import { useRef, useState } from 'react';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import type { AiBatchDecision, AiBatchResult, AiDecideInput, AiSuggestion } from '../../services/aiService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { formatAnswer } from '../fields/registry.ts';
import type { QuestionMeta } from '../renderer/types.ts';

type Autosave = ReturnType<typeof useAutosave>;

export interface SuggestionDecisionsOptions {
  auto: Autosave;
  definition: Pick<Definition, 'questions'>;
  suggestions: readonly AiSuggestion[];
  /** The server's own words for answers that began as a suggestion, by question. */
  provenance: Readonly<Record<QuestionId, string | undefined>>;
  onDecide?: ((input: Omit<AiDecideInput, 'submissionId'>) => Promise<{ version: number | undefined }>) | undefined;
  onDecideMany?: ((input: { expectedVersion: number; decisions: AiBatchDecision[] }) => Promise<AiBatchResult>) | undefined;
  /** Move the person to the box of this question (after Use, Edit, Dismiss). */
  focusQuestion: (id: QuestionId) => void;
  /** Keep a suggestion in view when its question already has a different answer (the one-screen page). */
  showWhenAnswered?: boolean;
}

/** The words for why a suggestion was left for the person (plain, no code words). */
export const SKIP_WORDS: Record<SkipReason, string> = {
  alreadyDecided: 'it had already been decided',
  wouldOverwrite: 'you had already answered it',
  notVisible: 'it is not needed with your other answers',
  invalid: 'the suggestion no longer fits the question',
};

/**
 * "Filled in 5 answers. 2 are left for you: 1 because you had already answered it; ..."
 * `revealed` is how many suggestions belong to questions that the accepted answers just made appear (a follow-up
 * with a suggestion of its own); they are still to check, and the sentence says so.
 */
export function acceptAllMessage(filled: number, skipped: readonly { reason: SkipReason }[], revealed = 0): string {
  const answers = (n: number): string => `${n} ${n === 1 ? 'answer' : 'answers'}`;
  const more = revealed > 0 ? ` ${revealed} more ${revealed === 1 ? 'suggestion' : 'suggestions'} to check.` : '';
  const head = filled === 0 ? 'No answers were filled in.' : `Filled in ${answers(filled)} from the suggestions.`;
  if (skipped.length === 0) return `${head} You can still change them.${more}`;
  const counts = new Map<SkipReason, number>();
  for (const s of skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const why = [...counts].map(([reason, n]) => `${n} because ${SKIP_WORDS[reason]}`).join('; ');
  return `${head} ${skipped.length === 1 ? '1 is' : `${skipped.length} are`} left for you: ${why}.${filled > 0 ? ' You can still change the filled answers.' : ''}${more}`;
}

export function useSuggestionDecisions(opts: SuggestionDecisionsOptions) {
  const { auto, definition, suggestions, provenance, onDecide, onDecideMany, focusQuestion, showWhenAnswered = false } = opts;
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  // Questions whose answer began as an AI suggestion, with the value suggested (undefined when only known from the server).
  const [aiOrigin, setAiOrigin] = useState<ReadonlyMap<QuestionId, AnswerValue | undefined>>(
    () => new Map(Object.entries(provenance).filter(([, label]) => label !== undefined).map(([id]) => [id, undefined] as const)),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [overwrite, setOverwrite] = useState<{ suggestion: AiSuggestion; decision: 'accept' | 'edit' } | null>(null);
  const [acceptAllResult, setAcceptAllResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingEdits = useRef(new Map<QuestionId, AiSuggestion>());

  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const answers = auto.answers;
  const visible = (id: QuestionId): boolean => byId.has(id) && isQuestionVisible(definition, answers, id);

  const open = new Map<QuestionId, AiSuggestion>();
  for (const s of suggestions) {
    if (s.status !== 'proposed' || handled.has(s.id) || !visible(s.questionId)) continue;
    const current = answers[s.questionId];
    if (!isAnswered(current) || (showWhenAnswered && !sameValue(current, s.value))) open.set(s.questionId, s);
  }
  const meta: Record<QuestionId, QuestionMeta | undefined> = {};
  for (const [id, s] of open) {
    const q = byId.get(id);
    if (q) meta[id] = { suggestion: { text: formatAnswer(q, s.value) } };
  }
  for (const [id, suggested] of aiOrigin) {
    if (open.has(id)) continue;
    const kept = suggested === undefined || sameValue(answers[id], suggested);
    meta[id] = { ...meta[id], origin: kept ? 'ai' : 'aiEdited', originLabel: provenance[id] };
  }
  const total = suggestions.filter((s) => visible(s.questionId)).length;

  const markHandled = (s: AiSuggestion, fromAi: boolean): void => {
    setHandled((prev) => new Set(prev).add(s.id));
    if (fromAi) setAiOrigin((prev) => new Map(prev).set(s.questionId, s.value));
  };

  const decide = async (s: AiSuggestion, decision: 'accept' | 'edit' | 'reject', replaceExisting = false, retried = false, press: { typed: number; cursor: Element | null } = { typed: auto.editCount(), cursor: document.activeElement }): Promise<void> => {
    setProblem(null);
    setOverwrite(null);
    setAcceptAllResult(null);
    if (!onDecide) return;
    // `press` is where the cursor was, and how much was typed anywhere, when the person pressed: they may move on while this
    // is on its way (the other answers are saved first, and the decision itself takes a moment).
    if (decision === 'reject') {
      markHandled(s, false);
      focusQuestion(s.questionId);
      try {
        await onDecide({ suggestionId: s.id, decision: 'reject' });
      } catch {
        setProblem('We could not record that you dismissed it. Nothing else changed.');
      }
      return;
    }
    if (decision === 'edit') {
      // A different answer is already there: ask first, as Use does (AI rule 2, a suggestion never overwrites what was typed).
      const there = auto.valueOf(s.questionId);
      if (!replaceExisting && isAnswered(there) && !sameValue(there, s.value)) {
        setOverwrite({ suggestion: s, decision: 'edit' });
        return;
      }
      // The person edits in the box; the edit is recorded once their text is saved (settleEdits).
      auto.change(s.questionId, s.value);
      pendingEdits.current.set(s.questionId, s);
      markHandled(s, true);
      focusQuestion(s.questionId);
      return;
    }
    if (!(await auto.flush())) {
      setProblem('Your other answers are not saved yet, so the suggestion was not used. Try again when the page says Saved.');
      return;
    }
    // Words typed here that the server never saw (not acceptable to save yet) would be replaced silently: ask first.
    if (!replaceExisting && auto.isUnsaved(s.questionId)) {
      setOverwrite({ suggestion: s, decision: 'accept' });
      return;
    }
    // Sending waits while the decision is on its way: it moves the version, and a save in between would clash with it.
    const release = auto.hold();
    const since = auto.editCount(s.questionId);
    try {
      const r = await onDecide({ suggestionId: s.id, decision: 'accept', expectedVersion: auto.version(), ...(replaceExisting ? { replaceExisting } : {}) });
      auto.adopt(s.questionId, s.value, r.version, since);
      markHandled(s, true);
      // The card the person pressed is gone; the cursor goes to the answer (WCAG 2.4.3), unless they have moved on since:
      // typed in any question, or put the cursor somewhere else.
      const now = document.activeElement;
      const stayed = now === press.cursor || now === null || now === document.body;
      if (auto.editCount() === press.typed && stayed) focusQuestion(s.questionId);
    } catch (error) {
      const f = toApiFailure(error);
      if (f.code === 'WOULD_OVERWRITE') setOverwrite({ suggestion: s, decision: 'accept' });
      else if (f.code === 'CONFLICT' && f.error?.currentVersion !== undefined && !retried) {
        // Saving stays on hold until the newer answers are read and shown; only then does the decision go again.
        const read = await auto.catchUp(f.error.currentVersion);
        release();
        if (read) await decide(s, decision, replaceExisting, true, press);
        else setProblem('Someone else changed this request and we could not check it yet. Nothing was changed. Try again.');
      } else setProblem('We could not use that suggestion. Nothing was changed. Try again, or write your own answer.');
    } finally {
      release();
    }
  };

  /** Records the edits the person made to suggestions, once their text is saved. */
  const settleEdits = async (): Promise<void> => {
    for (const [qid, s] of [...pendingEdits.current]) {
      const value = auto.valueOf(qid);
      pendingEdits.current.delete(qid);
      if (value === undefined || !onDecide) continue;
      try {
        const r = await onDecide({ suggestionId: s.id, decision: 'edit', editedValue: value, expectedVersion: auto.version(), replaceExisting: true });
        if (r.version !== undefined) auto.setVersion(r.version);
      } catch {
        setProblem('Your answer is saved, but we could not record that you edited a suggestion.');
      }
    }
  };

  /** "Accept all": every pending suggestion in one step. Nothing the person typed is replaced. */
  const acceptAll = async (retried = false): Promise<void> => {
    if (!onDecideMany || busy) return;
    const pending = [...open.values()];
    if (pending.length === 0) return;
    setProblem(null);
    setOverwrite(null);
    // Said afresh every time, so the same words twice in a row still bring focus to them again.
    setAcceptAllResult(null);
    setBusy(true);
    try {
      if (!(await auto.flush())) {
        setProblem('Your other answers are not saved yet, so nothing was filled in. Try again when the page says Saved.');
        return;
      }
      await settleEdits();
      // Words typed here that the server never saw are not replaced: those questions are left for the person.
      const unsent = pending.filter((s) => auto.isUnsaved(s.questionId));
      if (unsent.length > 0) pending.splice(0, pending.length, ...pending.filter((s) => !auto.isUnsaved(s.questionId)));
      if (pending.length === 0) {
        setAcceptAllResult(`No answers were filled in. ${unsent.length === 1 ? '1 is' : `${unsent.length} are`} left for you because you have typed words there that are not saved yet.`);
        return;
      }
      const release = auto.hold();
      const since = new Map(pending.map((s) => [s.questionId, auto.editCount(s.questionId)] as const));
      try {
        const res = await onDecideMany({ expectedVersion: auto.version(), decisions: pending.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })) });
        const done = res.applied.filter((a) => a.status === 'accepted');
        for (const a of done) {
          const s = pending.find((p) => p.id === a.id);
          if (s) {
            auto.adopt(a.questionId, a.proposedValue, res.version, since.get(a.questionId));
            markHandled(s, true);
          }
        }
        auto.setVersion(res.version);
        // Suggestions that were hidden before (a follow-up) and are on the form now, because of the answers just filled in.
        const after: Record<QuestionId, AnswerValue | undefined> = { ...answers };
        for (const a of done) after[a.questionId] = a.proposedValue;
        const revealed = suggestions.filter(
          (s) => s.status === 'proposed' && !handled.has(s.id) && byId.has(s.questionId) && !visible(s.questionId) && isQuestionVisible(definition, after, s.questionId) && !isAnswered(after[s.questionId]),
        ).length;
        const left = unsent.length > 0 ? ` ${unsent.length === 1 ? '1 more is' : `${unsent.length} more are`} left for you because you have typed words there that are not saved yet.` : '';
        setAcceptAllResult(acceptAllMessage(done.length, res.skipped, revealed) + left);
      } catch (error) {
        const f = toApiFailure(error);
        if (f.code === 'CONFLICT' && f.error?.currentVersion !== undefined && !retried) {
          // Saving stays on hold until the newer answers are read and shown.
          const read = await auto.catchUp(f.error.currentVersion);
          release();
          if (read) {
            setBusy(false);
            await acceptAll(true);
          } else setProblem('Someone else changed this request and we could not check it yet. Nothing was changed. Try again.');
          return;
        }
        setProblem('We could not fill in the suggestions. Nothing was changed. Try again, or use them one at a time.');
      } finally {
        release();
      }
    } finally {
      setBusy(false);
    }
  };

  return {
    /** Pending suggestions that are on the form now, by question. */
    open,
    /** Per-question state for the renderer (suggestion text, where an answer came from). */
    meta,
    /** All suggestions that belong on the form now (decided or not), for "N of M". */
    total,
    problem,
    /** The suggestion waiting for "Replace your answer?" (Use or Edit on a question that already has a different answer). */
    overwrite: overwrite?.suggestion ?? null,
    /** The person agreed to replace their answer: does what they pressed, over it. */
    confirmOverwrite: (): Promise<void> => (overwrite ? decide(overwrite.suggestion, overwrite.decision, true) : Promise.resolve()),
    dismissOverwrite: () => setOverwrite(null),
    acceptAllResult,
    busy,
    decide,
    settleEdits,
    acceptAll,
  };
}
