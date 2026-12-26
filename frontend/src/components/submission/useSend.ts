/**
 * useSend: the last step of a form (Send, or Send my answers), safe when the connection drops (S43, D-101).
 *  - One send at a time, and none while it is not known whether an earlier one was taken.
 *  - A lost answer is never "not sent" and never sent again by itself: the page says it cannot tell. `Reload` reads the request; when it has
 *    left the stage it was sent from it was sent, and the page goes on as if the answer had come (`onRead`). When not, the person stays.
 *  - Offline nothing leaves the page.
 *  - A refusal for an old version is looked into before anything is said: sent already (goes on), an answer somebody else changed (says so and
 *    shows it), or only a newer version of the same answers (sent once more with that version: a refusal means nothing was taken).
 * For every page that ends in a step of the requester: the page is wrapped in `FormReadAgain`, and `SendNotice` says `problem`.
 */
import type { SubmissionResponse, SubmitterSubmissionResponse, TransitionResponse } from '@intake/shared/api/submissions';
import { sameValue } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { SUBMISSION_QUERY_KEY, useTransition } from '../../hooks/queries/useSubmissions.ts';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { useSaveAfterDoubt } from '../../pages/Workspace/useSaveAfterDoubt.ts';
import { checksUnansweredMessage, toApiFailure, type KeptCheck } from '../../services/submissionService.ts';
import { WriteOffline } from '../../services/writeGate.ts';
import { isAnswerLost, readFresh, useReadAgain } from '../reviewer/answerLost.ts';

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

/** `lost`: this Send, or (`own: false`) an earlier step, may have been taken. */
export type SendProblem = { kind: 'lost'; own: boolean } | { kind: 'offline' } | { kind: 'refused'; text: string };

const CHANGED = 'Someone else changed this request. This page now shows the newest answers. Read them, then send again.';
const UNREAD = 'The request changed while this page was open, and we could not read it again. Check your connection, then send again.';
const NOT_SAVED = 'Your answers are not all saved yet, so nothing was sent. Try again when the page says Saved.';

type Auto = Pick<ReturnType<typeof useAutosave>, 'answers' | 'catchUp' | 'flush' | 'hasUnsaved' | 'retry' | 'valueOf' | 'version'>;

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
  /** The stage the request was sent from, while the answer to that Send is not known. */
  const lostFrom = useRef<string | null>(null);
  useSaveAfterDoubt(again.doubt, auto, submission.version);

  const readNow = (): SubmitterSubmissionResponse | undefined => {
    const now = qc.getQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(id));
    return now?.audience === 'submitter' ? now : undefined;
  };
  /** The request has left the stage it was sent from: it was sent. Taking it back (withdrawn) is not sending it. */
  const wentOn = (now: SubmitterSubmissionResponse, from: string): boolean => {
    if (finish.kind !== 'transition' || now.view.stage.id === from || now.view.stage.id === 'withdrawn') return false;
    finished.current = true;
    finish.onDone({ submission: now });
    return true;
  };
  /** Whether the server holds an answer this page does not show. */
  const differs = (now: SubmitterSubmissionResponse): boolean =>
    [...new Set([...Object.keys(now.view.answers), ...Object.keys(auto.answers)])].some((q) => !sameValue(now.view.answers[q]?.value, auto.valueOf(q)));

  /** The page was read again (Reload), before anything typed or shown was brought up to it. */
  const onRead = (): void => {
    const from = lostFrom.current;
    const now = readNow();
    if (from === null || now === undefined) return;
    lostFrom.current = null;
    if (wentOn(now, from)) return;
    setProblem(differs(now) ? { kind: 'refused', text: CHANGED } : null);
  };

  /** After a refusal for an old version (or stage): what is true now. */
  const lookAgain = async (from: string): Promise<'sent' | 'changed' | 'same' | 'unread'> => {
    try {
      await readFresh(qc, [SUBMISSION_QUERY_KEY(id)]);
    } catch {
      return 'unread';
    }
    const now = readNow();
    if (now === undefined) return 'unread';
    if (wentOn(now, from)) return 'sent';
    const changed = differs(now);
    if (!(await auto.catchUp(0))) return 'unread';
    return changed ? 'changed' : 'same';
  };

  const step = async (f: Extract<FormFinish, { kind: 'transition' }>): Promise<void> => {
    const from = submission.view.stage.id;
    for (let tries = 0; ; tries += 1) {
      try {
        const kept = f.keptChecks?.(auto.answers) ?? [];
        const res = await transition.mutateAsync({ transitionId: f.transitionId, expectedVersion: auto.version(), ...(kept.length > 0 ? { keptChecks: kept } : {}) });
        finished.current = true;
        f.onDone(res);
        return;
      } catch (error) {
        if (error instanceof WriteOffline) return setProblem({ kind: 'offline' });
        if (isAnswerLost(error)) {
          lostFrom.current = from;
          again.markLost();
          return setProblem({ kind: 'lost', own: true });
        }
        const failure = toApiFailure(error);
        if (failure.code === 'CONFLICT' || failure.code === 'WRONG_STAGE') {
          const found = await lookAgain(from);
          if (found === 'sent') return;
          if (found === 'changed') return setProblem({ kind: 'refused', text: CHANGED });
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
      if (again.doubt) return setProblem({ kind: 'lost', own: lostFrom.current !== null });
      if (!onlineManager.isOnline()) return setProblem({ kind: 'offline' });
    }
    sending.current = true;
    setProblem(null);
    try {
      if (!(await auto.flush())) return setProblem({ kind: 'refused', text: NOT_SAVED });
      await settleEdits?.();
      if (finish.kind === 'return') finish.onDone();
      else await step(finish);
    } finally {
      sending.current = false;
    }
  };

  // Once the doubt is over (whoever ended it) nothing is said to be unknown any more.
  const shown = problem?.kind === 'lost' && !again.doubt ? null : problem;
  return { send, onRead, problem: shown, reload: () => void again.run(), reading: again.state };
}
