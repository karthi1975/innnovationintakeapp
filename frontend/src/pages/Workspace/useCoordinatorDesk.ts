/**
 * useCoordinatorDesk: everything the coordinator page holds and does, apart from drawing it (ARCH-all-screens screen 2).
 *
 *  - the autosave of the stage's form, the one version every write uses, and `settled()`, which saves what is typed before a write;
 *  - `run`, the way a write fails in words: "This request changed" with Reload, or "That did not work";
 *  - the ONE open step of the page (ADR-S6). While it has words in it (the `StepWords` store), nothing else is started: the page says why;
 *  - the done note: what was just done, said once.
 * It draws nothing and owns no layout.
 */
import { takeBarAssign } from '../../hooks/stepRecord.ts';
import type { TransitionAction, StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { CarriedItem, WorkspaceView } from '@intake/shared/api/workspace';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { decisionViewIds } from '@intake/shared/engine/workflow/index';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useUnsaved } from '../../components/layout/unsaved/index.ts';
import { isAnswerLost, useReadAgain, type StepWords } from '../../components/reviewer/index.ts';
import { NO_STEP, type RoutingStep } from '../../components/routing/index.ts';
import { WORKSPACE_VIEW_KEY, useReadCurrentStaffAnswers, useWorkspaceActions } from '../../hooks/queries/useWorkspace.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useSaveAfterDoubt } from '../../hooks/useSaveAfterDoubt.ts';
import { useKeptAnswers } from './useKeptAnswers.ts';
import { NONE, sameStep, stepOffered, type OpenStep } from './openStep.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { WriteBlocked, WriteOffline } from '../../services/writeGate.ts';

export type Problem = { kind: 'changed' } | { kind: 'lost' } | { kind: 'error'; title: string; text: string };
export type { OpenStep };

export interface DeskInput {
  /** The words of the page's steps, held by the page above: they outlive a reload. */
  words: StepWords<OpenStep>;
  submission: StaffSubmissionResponse;
  view: WorkspaceView;
  definition: Definition;
  onStep: (label: string | null) => void;
  onReload: () => void;
}

export function useCoordinatorDesk({ submission, view, definition, onStep, onReload, words }: DeskInput) {
  const qc = useQueryClient();
  const reasonTyped = (): boolean => words.hasTyped();
  const me = useMe();
  const again = useReadAgain();
  const record = submission.submission;
  const id = record.id;
  const actions = useWorkspaceActions(id);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  const [notPublished, setNotPublished] = useState<string | null>(null);
  const [done, setDoneNote] = useState<{ text: string; seq: number } | null>(null);
  const [openValue, setOpenValue] = useState<OpenStep>(() => words.resume() ?? NONE);
  const orphan = useSyncExternalStore(words.subscribe, words.toCopy);
  const open = orphan !== null ? NONE : openValue; // words shown to copy: their step did not come back, nothing is open
  const [refused, setRefused] = useState(0);
  const [body, setBody] = useState<string | undefined>();

  // The decision is recorded on the governance page, never as a form here. Saved answers stay readable.
  const decisionViews = decisionViewIds(definition);
  const editable = submission.editableViewIds.filter((v) => !decisionViews.includes(v));
  const [viewId, setViewId] = useState<string | undefined>(editable[0]);
  const readCurrent = useReadCurrentStaffAnswers(id);
  const auto = useAutosave({ submissionId: id, viewId: viewId ?? '', definition, initialAnswers: record.answers, initialVersion: submission.version, readCurrent });
  useUnsaved('answer', auto.unsaved > 0 || auto.hasUnsaved(), Math.max(auto.unsaved, 1)); // an answer that did not save asks before leaving the page; it is not a step
  const left = useSyncExternalStore(words.subscribe, words.held); // left behind: said before leaving by what they are (an open step says its own)
  const MESSAGE = 'foot:step:requestInfo';
  const message = left.includes(MESSAGE);
  useUnsaved('reason', left.length > (message ? 1 : 0));
  useUnsaved('message', message);
  // Autosave follows the version only for this page's own writes (the server refuses with 409 when anyone else changed the request).
  const followDismiss = (version: number): void => {
    if (version === auto.version() + 1) auto.setVersion(version);
  };

  const setDone = useCallback((text: string) => setDoneNote((d) => ({ text, seq: (d?.seq ?? 0) + 1 })), []);

  const classify = (error: unknown): Problem => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') return { kind: 'changed' };
    if (isAnswerLost(error)) return { kind: 'lost' }; // it may have been taken: not said to have failed
    return { kind: 'error', title: 'That did not work.', text: f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message };
  };
  const describeError = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') {
      setProblem({ kind: 'changed' });
      return 'This request changed since you opened it. Reload to see what is new. What you wrote stays.';
    }
    const fields = f.error?.fieldErrors ? Object.values(f.error.fieldErrors).flat().join(' ') : '';
    return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : fields || f.message;
  };
  const run = async (fn: () => Promise<void>): Promise<void> => {
    try {
      setProblem(null);
      await fn();
    } catch (error) {
      setProblem(classify(error));
    }
  };
  const settled = async (): Promise<number> => {
    if (again.doubt) throw new WriteBlocked(); // nothing is saved or sent before the page was read again; typed answers stay
    if (!onlineManager.isOnline()) throw new WriteOffline(); // offline: refused at once, not after autosave's tries
    if (!(await auto.flush())) throw new Error('Your answers are not all saved yet. Use Try again beside the save status, then continue.');
    followDismiss(takeBarAssign(id) ?? 0); // the command bar's "Assign to me" on this request is this person's own step: follow it
    return auto.version();
  };

  const openStep = (next: OpenStep): void => {
    if (next.kind !== 'none' && open.kind !== 'none' && !sameStep(open, next) && words.openTyped()) {
      setRefused((n) => n + 1);
      return;
    }
    setRefused(0);
    words.remember(next);
    setOpenValue(next);
  };
  /** Before something that is not a step with a box (send, assign): refused while a step has words in it; a step without words closes. */
  const mayStartOther = (): boolean => {
    if (reasonTyped()) {
      setRefused((n) => n + 1);
      return false;
    }
    setRefused(0);
    if (open.kind !== 'none') openStep(NONE);
    return true;
  };
  // After a Reload: words of a step that did not come back (also a domain that cannot be chosen any more) are shown, once, to be copied.
  useEffect(() => words.takeOrphans(stepOffered(submission.actions, view.undo.available)), [words, submission.actions, view.undo.available, view.routing]);
  const routingStep: RoutingStep = open.kind === 'routing' ? open.step : NO_STEP;
  const footKey = open.kind === 'foot' ? open.key : 'none';
  const setRoutingStep = (step: RoutingStep): void => openStep(step.kind === 'none' ? (open.kind === 'routing' ? NONE : open) : { kind: 'routing', step });
  const setFootKey = (key: string): void => openStep(key === 'none' ? (open.kind === 'foot' ? NONE : open) : { kind: 'foot', key });

  const pending = new Set(view.pendingPublish);
  const isPrivate = (qid: string): boolean => pending.has(qid) || typed.has(qid);
  const activeView = definition.views.find((v) => v.id === viewId);
  const visiblePending = (activeView?.questionIds ?? []).filter((q) => isPrivate(q) && isAnswered(auto.answers[q]));
  const markAnswered = (ids: readonly string[]): Promise<void> =>
    run(async () => {
      await settled();
      const answers = Object.fromEntries(ids.map((q) => [q, (auto.valueOf(q) ?? null) as AnswerValue | null]));
      const res = await actions.commitAnswers.mutateAsync({ viewId: viewId ?? '', answers, commit: true, expectedVersion: auto.version() });
      auto.setVersion(res.version);
      setTyped((t) => new Set([...t].filter((q) => !ids.includes(q))));
      const after = qc.getQueryData<WorkspaceView>(WORKSPACE_VIEW_KEY(id));
      const stillPrivate = ids.filter((q) => after?.pendingPublish.includes(q));
      setNotPublished(
        stillPrivate.length > 0
          ? `${stillPrivate.length === 1 ? 'One answer is' : `${stillPrivate.length} answers are`} still not visible to the submitter. The server did not publish ${stillPrivate.length === 1 ? 'it' : 'them'}. Change the answer, then mark it answered again.`
          : null,
      );
    });
  const carried = view.carried.filter((c) => editable.includes(c.viewId));
  const confirmCarried = (items: readonly CarriedItem[]): Promise<void> =>
    run(async () => {
      let version = await settled();
      for (const vid of [...new Set(items.map((c) => c.viewId))]) {
        const group = items.filter((c) => c.viewId === vid);
        const res = await actions.confirmCarried.mutateAsync({ viewId: vid, questionIds: group.map((c) => c.targetId), expectedVersion: version });
        version = res.version;
        auto.setVersion(res.version);
        for (const c of group) if (c.suggested !== undefined) auto.adopt(c.targetId, c.suggested, res.version);
      }
    });
  const switchView = (v: string): void =>
    void run(async () => {
      await settled();
      setViewId(v);
    });

  const runStep = async (a: TransitionAction, reason: string | undefined, extra?: { governanceBodyId: string }): Promise<void> => {
    const expectedVersion = await settled();
    const res = await actions.step.mutateAsync({ transitionId: a.transitionId, expectedVersion, ...(reason ? { reason } : {}), ...(extra ?? {}) });
    auto.setVersion(res.submission.version);
    onStep(a.label);
  };
  const stepFailed = (error: unknown): void => setProblem(classify(error));
  const undoStep = async (reason: string): Promise<void> => {
    const expectedVersion = await settled();
    const res = await actions.undo.mutateAsync({ reason, expectedVersion });
    auto.setVersion(res.version);
    onStep(`${view.undo.label ?? 'last step'} (undone)`);
  };
  const assignToMe = async (): Promise<void> => {
    if (!mayStartOther()) return;
    await run(async () => {
      const oid = me.data?.oid;
      if (!oid) throw new Error('We could not tell who you are.');
      const res = await actions.assignToMe.mutateAsync({ oid, expectedVersion: await settled() });
      auto.setVersion(res.version);
    });
  };

  const decide = async (domain: string, kind: 'override' | 'manual', routed: boolean, reason: string): Promise<void> => {
    const expectedVersion = await settled();
    auto.setVersion((await actions.decideRouting.mutateAsync({ domain, body: { kind, routed, reason, expectedVersion } })).version);
  };
  const clear = async (domain: string, kind: 'override' | 'manual', reason: string): Promise<void> => {
    const expectedVersion = await settled();
    auto.setVersion((await actions.clearRouting.mutateAsync({ domain, body: { kind, reason, expectedVersion } })).version);
  };
  const joined = useRef<string[]>([]);
  const add = async (domains: string[], reason: string): Promise<void> => {
    const expectedVersion = await settled();
    const before = new Set(view.routing.routedDomains);
    const res = await actions.addRouting.mutateAsync({ domains, reason, expectedVersion });
    auto.setVersion(res.version);
    joined.current = res.routing.rows.filter((r) => r.routed === true && !before.has(r.domain) && !domains.includes(r.domain)).map((r) => r.label);
  };
  /** The done note for an add: what the person chose, and what the server's reply shows joined as well. */
  const addedWords = (text: string): string => {
    const extra = joined.current;
    joined.current = [];
    return extra.length === 0 ? text : `${text} ${extra.join(' and ')} ${extra.length > 1 ? 'join' : 'joins'} too.`;
  };
  const confirmRouting = async (): Promise<void> => {
    auto.setVersion((await actions.confirmRouting.mutateAsync(await settled())).version);
  };
  const resolveFlag = async (flagId: string, resolution: 'keep' | 'remove', reason: string): Promise<void> => {
    const expectedVersion = await settled();
    auto.setVersion((await actions.resolveFlag.mutateAsync({ flagId, body: { resolution, reason, expectedVersion } })).version);
  };
  const dismissCheck = async (questionId: string): Promise<void> => followDismiss((await actions.dismissKeptCheck.mutateAsync(questionId)).version);
  useSaveAfterDoubt(again.doubt, auto, submission.version);
  useKeptAnswers({ auto, words, activeView: definition.views.find((v) => v.id === viewId), questions: definition.questions, current: record.answers });
  const reload = (): void => {
    setProblem(null);
    words.markReload();
    void actions.reload().then(onReload);
  };

  const exported = useMemo<StaffSubmissionResponse>(() => {
    const answers: Record<string, AnswerValue> = { ...record.answers };
    for (const [qid, value] of Object.entries(auto.answers)) {
      if (value === undefined) delete answers[qid];
      else answers[qid] = value;
    }
    return { ...submission, submission: { ...record, answers } };
  }, [submission, record, auto.answers]);

  return {
    id,
    record,
    me,
    actions,
    auto,
    exported,
    problem,
    setProblem,
    reasonTyped,
    orphan,
    clearOrphan: () => {
      words.doneCopying();
      setOpenValue(NONE);
    },
    mayStartOther,
    refuse: () => setRefused((n) => n + 1),
    describeError,
    run,
    settled,
    stepFailed,
    editable,
    viewId,
    switchView,
    typed,
    setTyped,
    isPrivate,
    visiblePending,
    markAnswered,
    notPublished,
    carried,
    confirmCarried,
    open,
    routingStep,
    setRoutingStep,
    footKey,
    setFootKey,
    refused: refused > 0,
    refusedSeq: refused,
    done,
    setDone,
    body,
    setBody,
    onStep,
    runStep,
    undoStep,
    assignToMe,
    decide,
    clear,
    add,
    addedWords,
    confirmRouting,
    resolveFlag,
    dismissCheck,
    reload,
  };
}
