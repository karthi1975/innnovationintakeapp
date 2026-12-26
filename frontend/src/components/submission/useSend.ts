/**
 * useSend: the last step of a form (Send, or Send my answers), safe when the connection drops (S43, D-101).
 *  - One send at a time, and none while it is not known whether an earlier one was taken.
 *  - From the press until it is known what happened nothing on the page can be changed (`FormReadAgain` holds the fields).
 *  - A lost answer is never "not sent" and never sent again by itself: the page says it cannot tell. `Reload` reads the request; its history
 *    tells whether it was sent (`whatHappened`). Sent: the page goes on as if the answer had come, or stays for a new question asked since; words
 *    that did not go with it are shown to copy. Not sent: everything opens again.
 *  - Offline nothing leaves the page.
 *  - A refusal for an old version is looked into before anything is said: sent already (goes on), an answer somebody else changed (says so and
 *    shows it), or only a newer version of the same answers (sent once more with that version: a refusal means nothing was taken).
 *  - Every Send names the question the page was opened for. Once that is taken back or replaced nothing is sent, and what was written for it is kept to copy.
 * For every page that ends in a step of the requester: the page is wrapped in `FormReadAgain`, and `SendNotice` says `problem`.
 */
import type { SubmissionResponse, SubmitterSubmissionResponse, TransitionResponse } from '@intake/shared/api/submissions';
import { INFO_RESPONSE_VIEW_ID } from '@intake/shared/definitions/seed/index';
import { sameValue } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { hashKey, onlineManager, useQueryClient } from '@tanstack/react-query';
import { useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { SUBMISSION_QUERY_KEY, useTransition } from '../../hooks/queries/useSubmissions.ts';
import { openAsk } from '../../hooks/openAsk.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { useSaveAfterDoubt } from '../../hooks/useSaveAfterDoubt.ts';
import { checksUnansweredMessage, submissionService, toApiFailure, type KeptCheck } from '../../services/submissionService.ts';
import { WriteBlocked, WriteOffline } from '../../services/writeGate.ts';
import { isAnswerLost, readFresh, useReadAgain } from '../reviewer/answerLost.ts';
import { SendPageContext } from './sendPage.ts';
import { keepUnsentWords } from './unsentWords.ts';
import { pressedNow, whatHappened, wordsNotSent, writtenFor, type Pressed } from './whatHappened.ts';

export type FormFinish =
  /** Send: runs a workflow step (`submit`, `respondInfo`). `onDone` gets the request as it is after the step. */
  | {
      kind: 'transition';
      transitionId: string;
      label: string;
      onDone: (res: Pick<TransitionResponse, 'submission'>) => void;
      /** The checks the requester chose to keep, for these answers (C2); sent with the transition when there are any. */
      keptChecks?: ((answers: AnswerMap) => KeptCheck[]) | undefined;
    }
  /** Done: nothing to send; return to where the person came from (editing while a question is open). */
  | { kind: 'return'; label: string; onDone: () => void };

/** `lost`: this Send, or (`own: false`) an earlier step, may have been taken. `askedAgain`: `who` asked something new; `sent`: the answers before were sent; `here`: on this page. */
export type SendProblem =
  { kind: 'lost'; own: boolean } | { kind: 'offline' } | { kind: 'refused'; text: string } | { kind: 'askedAgain'; who: string; sent: boolean; here: boolean };

const CHANGED = 'Someone else changed this request. This page now shows the newest answers. Read them, then send again.';
const UNREAD = 'The request changed while this page was open, and we could not read it again. Check your connection, then send again.';
const NOT_SAVED = 'Your answers are not all saved yet, so nothing was sent. Try again when the page says Saved.';
const TAKEN_BACK = 'The question was taken back while you were writing, so there is nothing to send. What you wrote stays on this page: copy what you want to keep.';
const CLOSED = 'This request can no longer be sent from here. What you wrote stays on this page: copy what you want to keep.';

type Auto = Pick<ReturnType<typeof useAutosave>, 'answers' | 'catchUp' | 'hasUnsaved' | 'retry' | 'saveNow' | 'questionMoved' | 'unsavedAnswers' | 'valueOf' | 'version'>;

export interface SendOptions {
  submission: SubmitterSubmissionResponse;
  finish: FormFinish;
  auto: Auto;
  /** Lets the decisions on AI suggestions that are still on their way arrive first. */
  settleEdits?: (() => Promise<unknown>) | undefined;
}

export function useSend({ submission, finish, auto, settleEdits }: SendOptions) {
  const id = submission.view.id;
  const qc = useQueryClient();
  const transition = useTransition(id);
  const again = useReadAgain();
  const [problem, setProblem] = useState<SendProblem | null>(null);
  const sending = useRef(false);
  const finished = useRef(false);
  const mounted = useRef(true);
  const reply = finish.kind === 'transition' && finish.transitionId === 'respondInfo';
  /** What was known when Send was pressed, until it is known what happened. `lost`: its answer did not come. */
  const pressed = useRef<Pressed | null>(null);
  const lost = useRef(false);
  const page = useContext(SendPageContext);
  const definition = useDefinition(submission.view.typeId, submission.definitionVersion).data;
  /** The question this form was opened for, and what was known then. */
  const [opened] = useState(() => ({ ...pressedNow(submission.view), ask: openAsk(submission.view), followUps: submission.view.infoRequest?.followUps ?? [] }));
  /** This Send left the browser and was not refused: what was saved went with it, or may have. */
  const issued = useRef(false);
  const [, drawAgain] = useReducer((n: number) => n + 1, 0);
  useSaveAfterDoubt(again.doubt, auto, submission.version);

  const readNow = (): SubmitterSubmissionResponse | undefined => {
    const now = qc.getQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(id));
    return now?.audience === 'submitter' ? now : undefined;
  };
  /** When the request says it was sent, the page goes on: to the receipt, or to the new question asked since. */
  const wentOn = (now: SubmitterSubmissionResponse, from: Pressed): boolean => {
    if (finish.kind !== 'transition') return false;
    const { sent, asked } = whatHappened(now.view, finish.transitionId, from);
    if (!sent || (asked && page === null)) return false;
    keepWords(now);
    if (asked) {
      page?.setAsked(asked);
      drawAgain();
      return true;
    }
    goOn({ submission: now });
    return true;
  };
  const keepWords = (now: SubmitterSubmissionResponse, why: 'sent' | 'saved' = 'sent'): void =>
    keepUnsentWords(qc, id, wordsNotSent(auto.unsavedAnswers(), now.view, [...(definition?.questions ?? []), ...opened.followUps]), why);
  /** The question is gone: the reply written for it is kept whole, also what was saved of it (the server does not carry it to the next question). */
  const keepReply = (now: SubmitterSubmissionResponse): void => {
    const ids = definition?.views.find((v) => v.id === INFO_RESPONSE_VIEW_ID)?.questionIds ?? [];
    if (reply) keepUnsentWords(qc, id, writtenFor([...(definition?.questions.filter((q) => ids.includes(q.id)) ?? []), ...opened.followUps], now.view, auto.valueOf));
  };
  const goOn = (res: Pick<TransitionResponse, 'submission'>): void => {
    if (finish.kind !== 'transition' || !mounted.current) return; // gone to another page meanwhile: the person stays there
    finished.current = true;
    page?.markSent();
    finish.onDone(res);
  };
  /** Another question is open now than the one this form was opened for. */
  const replaced = (now: SubmitterSubmissionResponse): boolean => opened.ask !== undefined && openAsk(now.view) !== undefined && openAsk(now.view) !== opened.ask;
  /** Whether the server holds an answer this page does not show. */
  const differs = (now: SubmitterSubmissionResponse): boolean =>
    [...new Set([...Object.keys(now.view.answers), ...Object.keys(auto.answers)])].some((q) => !sameValue(now.view.answers[q]?.value, auto.valueOf(q)));

  /** The page was read again (Reload), before anything typed or shown was brought up to it. */
  const onRead = (): void => {
    const from = pressed.current;
    const now = readNow();
    if (from === null || !lost.current || finished.current) return;
    lost.current = false;
    issued.current = now === undefined || wentOn(now, from);
    if (finished.current) return;
    page?.setHeld(false);
    if (now !== undefined)
      setProblem(!whatHappened(now.view, finish.kind === 'transition' ? finish.transitionId : '', from).sent && differs(now) ? { kind: 'refused', text: CHANGED } : null);
  };

  // The request can be read by itself while Send is on its way or not known (the window got the focus): when it was sent the form leaves the page with that
  // read, so the page goes on before it is drawn.
  const onNews = useRef<() => void>(() => undefined);
  useEffect(() => {
    onNews.current = () => {
      const from = pressed.current;
      const now = readNow();
      if ((!lost.current && !sending.current) || finished.current || from === null || now === undefined || now.view.stage.id === from.stage) return;
      wentOn(now, from);
    };
  });
  useEffect(
    () =>
      qc.getQueryCache().subscribe((e) => {
        if (e.type === 'updated' && e.action.type === 'success' && e.query.queryHash === hashKey(SUBMISSION_QUERY_KEY(id))) onNews.current();
      }),
    [qc, id],
  );

  // The request moved on without a Send from here (the question was withdrawn, it was sent from another tab) and the form leaves the page: what was
  // typed and not saved is kept for the page that takes its place. Leaving by the person's own choice keeps nothing (the request is still open).
  const onGone = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    onGone.current = () => {
      const now = readNow();
      if (finished.current || now === undefined) return;
      const open = now.editableViewIds.includes(reply ? INFO_RESPONSE_VIEW_ID : 'round1') && (!reply || openAsk(now.view) !== undefined);
      if (open) return;
      if (reply && !whatHappened(now.view, 'respondInfo', opened).sent) keepReply(now);
      keepWords(now, 'saved');
    };
  });
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onGone.current();
    };
  }, []);

  // Another question is asked now than when the form opened: the form is drawn anew for it, with its own old answers and an empty reply. What
  // was written for the first one is shown to copy. Not while a Send is not settled: Reload tells that first.
  const drawn = useRef(false);
  useLayoutEffect(() => {
    if (drawn.current || !replaced(submission) || sending.current || lost.current || finished.current) return;
    drawn.current = true;
    const { asked } = whatHappened(submission.view, 'respondInfo', opened);
    if (!issued.current) keepReply(submission);
    keepWords(submission);
    page?.setAsked(asked ?? { who: submission.view.infoRequest?.askedBy ?? '', sent: false });
    page?.startAgain();
  });

  /** The answers could not all be saved, and the page has said so: whether there is still something to send, without touching what is on the page. */
  const lookWhy = async (from: Pressed): Promise<void> => {
    const now = await submissionService.get(id).catch(() => undefined);
    // Not when the person has left, or has pressed Send again meanwhile.
    if (now?.audience !== 'submitter' || !mounted.current || sending.current || finished.current || pressed.current !== from) return;
    if (wentOn(now, from)) void qc.invalidateQueries({ queryKey: SUBMISSION_QUERY_KEY(id) });
    else if (replaced(now)) qc.setQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(id), now);
    else if (now.editableViewIds.length === 0) setProblem({ kind: 'refused', text: from.stage === 'moreInfo' ? TAKEN_BACK : CLOSED });
  };

  /** After a refusal for an old version (or stage): what is true now. */
  const lookAgain = async (from: Pressed): Promise<'gone' | 'changed' | 'same' | 'unread'> => {
    try {
      await readFresh(qc, [SUBMISSION_QUERY_KEY(id)]);
    } catch {
      return 'unread';
    }
    const now = readNow();
    if (now === undefined) return 'unread';
    // Sent already, or the question was taken back or replaced: this form has nothing more to send, and the page goes on by itself.
    if (wentOn(now, from) || (opened.ask !== undefined && openAsk(now.view) !== opened.ask)) return 'gone';
    const changed = differs(now);
    if (!(await auto.catchUp(0))) return 'unread';
    return changed ? 'changed' : 'same';
  };

  const cannotTell = (): void => {
    lost.current = true;
    issued.current = true;
    again.markLost();
    setProblem({ kind: 'lost', own: true });
  };
  const step = async (f: Extract<FormFinish, { kind: 'transition' }>, from: Pressed): Promise<void> => {
    for (let tries = 0; ; tries += 1) {
      try {
        const kept = f.keptChecks?.(auto.answers) ?? [];
        issued.current = true;
        const ask = reply && opened.ask !== undefined ? { answersAskAt: opened.ask } : {};
        const res = await transition.mutateAsync({ transitionId: f.transitionId, expectedVersion: auto.version(), ...ask, ...(kept.length > 0 ? { keptChecks: kept } : {}) });
        if (finished.current) return;
        if (mounted.current && res.submission.audience === 'submitter') keepWords(res.submission);
        return goOn(res);
      } catch (error) {
        if (finished.current) return;
        issued.current = false;
        if (error instanceof WriteOffline) return setProblem({ kind: 'offline' });
        // Held back for another step whose answer was lost: this Send did not leave the browser, so nothing about it is unknown.
        if (error instanceof WriteBlocked) return setProblem({ kind: 'lost', own: false });
        if (isAnswerLost(error)) return cannotTell();
        const failure = toApiFailure(error);
        if (failure.code === 'CONFLICT' || failure.code === 'WRONG_STAGE' || failure.code === 'QUESTION_CHANGED') {
          const found = await lookAgain(from);
          if (found === 'gone') return;
          if (found === 'changed') return setProblem({ kind: 'refused', text: CHANGED });
          // The same Send may have arrived twice, and the first one been taken: not known until the request is read.
          if (found === 'unread' && failure.code === 'QUESTION_CHANGED') return cannotTell();
          if (found === 'unread') return setProblem({ kind: 'refused', text: UNREAD });
          if (failure.code === 'CONFLICT' && tries === 0) continue;
          return setProblem({ kind: 'refused', text: failure.code === 'CONFLICT' ? 'The request was being saved at the same moment. Send it again.' : failure.message });
        }
        return setProblem({ kind: 'refused', text: checksUnansweredMessage(failure) ?? (failure.error?.blockedBy?.length ? failure.error.blockedBy.join(' ') : failure.message) });
      }
    }
  };

  const send = async (): Promise<void> => {
    if (sending.current || finished.current) return;
    if (finish.kind === 'transition') {
      if (again.doubt) return setProblem({ kind: 'lost', own: lost.current });
      if (!onlineManager.isOnline()) return setProblem({ kind: 'offline' });
    }
    sending.current = true;
    setProblem(null);
    const from = pressedNow(submission.view);
    if (finish.kind === 'transition') {
      pressed.current = from;
      page?.setHeld(true);
      page?.setAsked(null);
    }
    let saved = true;
    try {
      // Nothing is sent before everything is saved: the first save that fails ends the press (its retries go on, and never send).
      if (!(await auto.saveNow())) {
        // Written for a question that is not open any more: the page was given what is true now, and goes on from there.
        const now = auto.questionMoved() ? readNow() : undefined;
        if (now !== undefined) return void wentOn(now, from);
        setProblem({ kind: 'refused', text: NOT_SAVED });
        saved = false;
        return;
      }
      await settleEdits?.();
      if (!mounted.current && finish.kind === 'return') return;
      if (finish.kind === 'return') finish.onDone();
      else await step(finish, from);
    } finally {
      sending.current = false;
      if (!lost.current && !finished.current) page?.setHeld(false);
      if (!saved && finish.kind === 'transition') void lookWhy(from);
      drawAgain(); // what waited for this press to end is drawn now
    }
  };

  // Once the doubt is over (whoever ended it) nothing is said to be unknown any more.
  const known = problem?.kind === 'lost' && !again.doubt ? null : problem;
  const asked = page?.asked;
  const shown = useMemo<SendProblem | null>(
    () => known ?? (asked ? { kind: 'askedAgain', who: asked.who, sent: asked.sent, here: finish.kind === 'transition' } : null),
    [known, asked, finish.kind],
  );
  return { send, onRead, problem: shown, reload: () => void again.run(), reading: again.state };
}
