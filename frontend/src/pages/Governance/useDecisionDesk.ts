/**
 * useDecisionDesk: what the governance page holds and does apart from drawing it. The choices live ABOVE the page (the shell), so a
 * Reload that starts the page again never loses one. Recording is two writes, a save and then the step; it is built so that a retry after
 * a half-finished attempt works and every message is true:
 *   - the save failed: nothing was recorded;
 *   - the save worked and the step failed: the choices ARE saved, the decision is not recorded, and pressing the button again does only the step;
 *   - the request changed under us: every choice is kept, nothing was recorded, and Reload shows what is new.
 */
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { sameValue } from '@intake/shared/engine/answers/index';
import { useRef, useState } from 'react';
import { answersToSend, governanceViewId, missingQuestions, missingSentence, shownQuestions, viewQuestions } from '../../components/governance/index.ts';
import { decisionSentence } from '../../components/governance/restate.ts';
import { isAnswerLost, isDefiniteRefusal } from '../../components/reviewer/answerLost.ts';
import { joinNames } from '../../components/signoff/index.ts';
import type { SeenVersion } from '../../hooks/useSeenVersion.ts';
import { useGovernanceActions } from '../../hooks/queries/useDomains.ts';
import { toApiFailure } from '../../services/submissionService.ts';

export type Choices = Record<string, AnswerValue | undefined>;
export type Problem = { kind: 'changed' } | { kind: 'failed'; text: string; reload?: true };

export interface DecisionDeskInput {
  id: string;
  data: StaffSubmissionResponse;
  seen: SeenVersion;
  definition: Definition;
  peers: readonly { domain: string; label: string; status: string }[];
  values: Choices;
  setValue: (questionId: string, value: AnswerValue | undefined) => void;
  /** What was loaded (the date prefilled as today counts as loaded): a choice that differs from it is not yet recorded. */
  baseline: Choices;
  onDone: (kind: 'recorded' | 'reopened', text: string) => void;
  /** The step may or may not have been taken (no answer, or a server fault): held by the page until a fresh read, and the button waits. */
  unconfirmed: boolean;
  onUnconfirmed: () => void;
  /** This person pressed the button (the page then knows a decision that appears may be their own). */
  onAttempt: () => void;
  /** This person's own save worked: what the server holds now for the form's questions (null: cleared). */
  onSaved: (sent: Record<string, AnswerValue | null>) => void;
  /** Read the request and the sign-offs again without starting the page over. */
  onRefresh: () => void;
}

export function useDecisionDesk({ id, data, seen, definition, peers, values, setValue, baseline, onDone, unconfirmed, onUnconfirmed, onAttempt, onSaved, onRefresh }: DecisionDeskInput) {
  const act = useGovernanceActions(id);
  const sub = data.submission;
  const viewId = governanceViewId(definition);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  // The save that worked, so a retry after a failed step does not save again (and expects the version that save made).
  const saved = useRef<{ version: number; key: string } | null>(null);
  // What the server holds for these questions after the last save of this page (not what it held when the page opened).
  const [held, setHeld] = useState<Choices | null>(null);

  const answers = answersToSend(definition, viewId, values, held ?? sub.answers);
  const missing = missingQuestions(definition, viewId, values);
  const waiting = peers.filter((p) => p.status !== 'signedOff');
  const openFlags = sub.misrouteFlags.filter((f) => f.status === 'open');
  const label = (d: string): string => peers.find((p) => p.domain === d)?.label ?? d;
  const holds: string[] = [
    ...(waiting.length > 0 ? [`Waiting for ${joinNames(waiting.map((p) => p.label))}.`] : []),
    ...(openFlags.length > 0
      ? [`${joinNames(openFlags.map((f) => label(f.domain)))} ${openFlags.length === 1 ? 'was' : 'were'} flagged as misrouted. The coordinator resolves the flag first.`]
      : []),
  ];

  // The server only sees SAVED answers, so before the click it asks to "Answer X" for questions typed here: those are this form's own checks.
  const formLabels = new Set(viewQuestions(definition, viewId).map((q) => q.label));
  const record = data.actions.find((a) => a.transitionId === 'recordDecision');
  const serverReasons = (record?.reasons ?? []).filter((r) => {
    const m = /^Answer\s+["'\u201c](.+?)["'\u201d]\s+to continue\.?$/.exec(r.trim());
    return !(m?.[1] !== undefined && formLabels.has(m[1]));
  });
  const blockedBy = unconfirmed
    ? 'Reload first to see whether it was recorded.'
    : holds.length > 0
      ? holds.join(' ')
      : record === undefined
        ? 'This step is not available now.'
        : (missingSentence(missing) ??
          (record?.allowed === false && serverReasons.length > 0
            ? serverReasons.join(' ')
            : record?.allowed === false && record.reasons.length === 0
              ? 'This step is not available now.'
              : null));

  const sentence = decisionSentence({
    definition,
    viewId,
    answers,
    transitions: definition.workflow.transitions,
    submitterName: sub.submitter.name,
  });
  const dirty = (): boolean => {
    const keys = new Set([...Object.keys(values), ...Object.keys(baseline)]);
    const shown = new Set(shownQuestions(definition, viewId, values).map((q) => q.id));
    return [...keys].some((k) => shown.has(k) && !sameValue(values[k], baseline[k]));
  };

  const describe = (error: unknown): Problem => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') return { kind: 'changed' };
    const fields = f.error?.fieldErrors ? Object.values(f.error.fieldErrors).flat().join(' ') : '';
    return {
      kind: 'failed',
      text: f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : fields || f.message,
    };
  };

  const recordIt = async (): Promise<void> => {
    if (sending.current || blockedBy !== null) return;
    sending.current = true;
    onAttempt();
    setBusy(true);
    setProblem(null);
    const key = JSON.stringify(answers);
    let wasSaved = false;
    try {
      let version = seen.get();
      if (saved.current !== null && saved.current.key === key) version = saved.current.version;
      else {
        const res = await act.save.mutateAsync({ viewId, answers, commit: true, expectedVersion: saved.current?.version ?? seen.get() });
        saved.current = { version: res.version, key };
        seen.own(res.version);
        onSaved(answers);
        version = res.version;
        const next: Choices = { ...(held ?? sub.answers) };
        for (const [q, v] of Object.entries(answers))
          if (v === null) delete next[q];
          else next[q] = v;
        setHeld(next);
      }
      wasSaved = true;
      seen.own((await act.record.mutateAsync({ transitionId: 'recordDecision', expectedVersion: version })).submission.version);
      onDone('recorded', 'The decision was recorded.');
    } catch (error) {
      const p = describe(error);
      if (p.kind === 'changed') setProblem(p);
      else if (!wasSaved) {
        const text = `${(p.kind === 'failed' ? p.text : '').replace(/\s*Nothing was recorded\.$/, '')} Nothing was recorded.`.trim();
        // A refusal of the save that is not about the answers themselves (the request left governance, or this person may not change it any more):
        // the request is read again so the page shows what is true, and Reload stays beside the refusal if that read fails.
        if (isDefiniteRefusal(error) && toApiFailure(error).code !== 'VALIDATION') {
          setProblem({ kind: 'failed', text, reload: true });
          onRefresh();
        } else setProblem(isAnswerLost(error) ? { kind: 'failed', text, reload: true } : { kind: 'failed', text }); // a lost save holds the page (see writeGate): Reload ends it
      } else if (!isDefiniteRefusal(error)) {
        // No answer, or a server fault, on the step: it may have been recorded. Say nothing is recorded only after a fresh read shows it.
        onUnconfirmed();
      } else {
        setProblem({ kind: 'failed', text: `${p.kind === 'failed' ? p.text : ''} Your choices are saved, but the decision was not recorded.`.trim() });
        // The reason may be a sign-off that was withdrawn or a flag raised meanwhile: the page reads them again to say so itself.
        onRefresh();
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return {
    viewId,
    answers,
    missing,
    holds,
    openFlags,
    blockedBy,
    sentence,
    dirty: dirty(),
    problem,
    busy,
    recordIt,
    setValue,
  };
}
