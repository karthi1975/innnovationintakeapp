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
import { joinNames } from '../../components/signoff/index.ts';
import { useGovernanceActions } from '../../hooks/queries/useDomains.ts';
import { toApiFailure } from '../../services/submissionService.ts';

export type Choices = Record<string, AnswerValue | undefined>;
export type Problem = { kind: 'changed' } | { kind: 'unconfirmed' } | { kind: 'failed'; text: string };

export interface DecisionDeskInput {
  id: string;
  data: StaffSubmissionResponse;
  definition: Definition;
  peers: readonly { domain: string; label: string; status: string }[];
  values: Choices;
  setValue: (questionId: string, value: AnswerValue | undefined) => void;
  /** What was loaded (the date prefilled as today counts as loaded): a choice that differs from it is not yet recorded. */
  baseline: Choices;
  onDone: (text: string) => void;
}

const SAVED_NOT_RECORDED = 'Your choices were saved, but the decision was not recorded. Press Record decision to try again.';

export function useDecisionDesk({ id, data, definition, peers, values, setValue, baseline, onDone }: DecisionDeskInput) {
  const act = useGovernanceActions(id);
  const sub = data.submission;
  const viewId = governanceViewId(definition);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  // The save that worked, so a retry after a failed step does not save again (and expects the version that save made).
  const saved = useRef<{ version: number; key: string } | null>(null);

  const answers = answersToSend(definition, viewId, values, sub.answers);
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
  const blockedBy =
    holds.length > 0
      ? holds.join(' ')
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
    setBusy(true);
    setProblem(null);
    const key = JSON.stringify(answers);
    let wasSaved = false;
    try {
      let version = data.version;
      if (saved.current !== null && saved.current.key === key) version = saved.current.version;
      else {
        const res = await act.save.mutateAsync({
          viewId,
          answers,
          commit: true,
          expectedVersion: saved.current?.version ?? data.version,
        });
        saved.current = { version: res.version, key };
        version = res.version;
      }
      wasSaved = true;
      await act.record.mutateAsync({
        transitionId: 'recordDecision',
        expectedVersion: version,
      });
      onDone('The decision was recorded.');
    } catch (error) {
      const p = describe(error);
      // No answer at all on the step: it may have been recorded, so "not recorded" would not be true. On the save, nothing was decided.
      if (wasSaved && toApiFailure(error).network) setProblem({ kind: 'unconfirmed' });
      else if (p.kind === 'failed')
        setProblem({
          kind: 'failed',
          text: wasSaved ? SAVED_NOT_RECORDED : `${p.text.replace(/\s*Nothing was recorded\.$/, '')} Nothing was recorded.`.trim(),
        });
      else setProblem(p);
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
