/**
 * The analyst's workspace for one request (D-22, D-25, D-41, D-45, D-46, D-55). One screen, one job:
 *   - a compact header: reference, title, stage, assignee, save status;
 *   - above the work, only what needs attention: open misroute flags, the undo for the analyst's own last step;
 *   - the work: carried-forward proposals to confirm, then the stage's questions in the many-questions layout
 *     with a section outline (questions and sections appear and hide as the definition's conditions say);
 *   - the rail: next steps (the one primary action), routing with reasons, and what the submitter said.
 *
 * Who sees what is said once, in the header, and on each answer: an answer is private until it is marked
 * answered, and the submitter sees only the answers that were marked (D-25, D-41). That line is shown only when the
 * person can edit something in this stage; otherwise the request's own text opens the main column (UX-5).
 * HCI: Perceptibility (stage, owner, save status, privacy), Constraints (a blocked step says why), Tolerance
 * (undo, a reason for every consequential step), Learned helplessness (a stale request says so and offers Reload).
 */
import { makeStyles } from '@fluentui/react-components';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { CarriedItem, WorkspaceView } from '@intake/shared/api/workspace';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { decisionViewIds } from '@intake/shared/engine/workflow/index';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { AppFollowUps } from '../../components/ai/followUps/AppFollowUps.tsx';
import { AppCommitteeSummary } from '../../components/ai/summary/AppCommitteeSummary.tsx';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppBadge, AppButton, AppDisclosure, AppLink, AppMessageBar, AppTabs, type AppTab } from '../../components/common/index.ts';
import { DoorWork } from '../../components/doors/index.ts';
import { AppStaffRequestExport } from '../../components/export/index.ts';
import { AppSaveStatus } from '../../components/layout/AppSaveStatus.tsx';
import { useBackToList } from '../../hooks/useBackToList.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppFormRenderer } from '../../components/renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../../components/renderer/types.ts';
import { AppAnswerList, AppCarriedForward, AppPanel, AppReasonDialog, AppWorkspaceSteps } from '../../components/reviewer/index.ts';
import { AppKeptChecks, AppRoutingPanel } from '../../components/routing/index.ts';
import { AppSimilarRequests, retrievalApplies } from '../../components/similar/index.ts';
import { SaveProblems } from '../../components/submission/SaveProblems.tsx';
import { MoveVersionDialog } from '../../components/admin/MoveVersionDialog.tsx';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { isAdmin, useMe } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { WORKSPACE_VIEW_KEY, useReadCurrentStaffAnswers, useWorkspaceActions } from '../../hooks/queries/useWorkspace.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import type { MisrouteFlagView } from '@intake/shared/api/workspace';

export interface WorkspaceLoadedProps {
  submission: StaffSubmissionResponse;
  view: WorkspaceView;
  definition: Definition;
  lastStep: string | null;
  onStep: (label: string | null) => void;
  onReload: () => void;
}

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  header: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  muted: { color: brand.slateGray },
  columns: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    columnGap: density.gap.page,
    rowGap: density.gap.section,
    alignItems: 'start',
    [media.wide]: { gridTemplateColumns: `minmax(0, 1fr) ${density.width.rail}` },
  },
  main: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  rail: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  tabs: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, margin: 0, padding: 0, listStyleType: 'none' },
  answerNote: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  footer: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, ...textStyle.small, color: brand.slateGray },
  flagActions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, paddingTop: density.gap.tight },
});

type Problem = { kind: 'changed' } | { kind: 'error'; title: string; text: string };

export function WorkspaceLoaded({ submission, view, definition, lastStep, onStep, onReload }: WorkspaceLoadedProps) {
  const styles = useStyles();
  const qc = useQueryClient();
  const me = useMe();
  const record = submission.submission;
  const id = record.id;
  const requestName = record.reference ?? (record.title || 'this request');
  usePageTitle({ request: record.reference, page: 'Request' });
  const backToQueue = useBackToList(id, '/');
  const actions = useWorkspaceActions(id);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [flagDialog, setFlagDialog] = useState<{ flag: MisrouteFlagView; resolution: 'keep' | 'remove' } | null>(null);
  const [undoDialog, setUndoDialog] = useState(false);
  const [moveDialog, setMoveDialog] = useState(false);
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  const [notPublished, setNotPublished] = useState<string | null>(null);
  const [tab, setTab] = useState('work');
  // Kept checks: asking the routing panel to open its "Add" dialog, and where focus goes when there is nothing to open.
  const [addRequest, setAddRequest] = useState<{ domain: string; token: number; opener?: HTMLElement } | null>(null);
  /** The kept check whose "Add <domain>" opened the dialog: when that add succeeds the check is closed in the same act (A10). */
  const addFromCheck = useRef<{ domain: string; questionId: string } | null>(null);
  const [dismissedNote, setDismissedNote] = useState<string | null>(null);
  const routingRef = useRef<HTMLDivElement>(null);
  const doors = useDoorsOverview(id);
  const types = useTypes();
  // Sample data: a request run under a sample rubric. Its PDFs say "Sample" in words.
  const sampleData = definition.rubrics.some((r) => r.status === 'sample');
  const doorCount = doors.data?.requirements.length ?? 0;

  // The governance decision is recorded on the governance page ("Record the decision…" in Next steps), never as a form here: nothing
  // typed here would be recorded, and the answers are not visible to the submitter until the decision is. Saved answers stay readable below.
  const decisionViews = decisionViewIds(definition);
  const editable = submission.editableViewIds.filter((v) => !decisionViews.includes(v));
  const [viewId, setViewId] = useState<string | undefined>(editable[0]);
  const readCurrent = useReadCurrentStaffAnswers(id);
  const auto = useAutosave({
    submissionId: id,
    viewId: viewId ?? '',
    definition,
    initialAnswers: record.answers,
    // The version the answers were read with: the workspace view is a separate read and may be newer (a colleague saved between the two).
    initialVersion: submission.version,
    readCurrent,
  });
  // Autosave follows the version only for this page's own writes (a step, routing, confirming carried values, a write on an
  // IT domain need): each one passes the version it got. A newer version from anyone else is never followed here: the next
  // save is then answered 409 with the current answers, which autosave turns into the conflict dialog or adopts when nothing differs.
  // Every write above names the version this page knew, so the server refuses it (409) when anyone else changed the request:
  // the version it answers with is then ours plus one, and following it hides nothing. A door write does not move the request's version.
  // The kept-check dismiss is the exception: the server applies it to whatever version it finds, so it is followed only when it moved
  // the request by exactly one from the version this page knew (otherwise someone else's change is in it, and the next save says so).
  const followDismiss = (version: number): void => {
    if (version === auto.version() + 1) auto.setVersion(version);
  };

  // The PDF is made from the answers as the person sees them now (typed ones included), not from those read when the page opened.
  const exported = useMemo<StaffSubmissionResponse>(() => {
    const answers: Record<string, AnswerValue> = { ...record.answers };
    for (const [qid, value] of Object.entries(auto.answers)) {
      if (value === undefined) delete answers[qid];
      else answers[qid] = value;
    }
    return { ...submission, submission: { ...record, answers } };
  }, [submission, record, auto.answers]);

  const formDefinition = useMemo<FormDefinition>(
    () => ({ sections: definition.sections, questions: definition.questions, views: definition.views.map((v) => ({ ...v, contextViewIds: [] })) }),
    [definition],
  );
  const byId = useMemo(() => new Map(definition.questions.map((q) => [q.id, q] as const)), [definition.questions]);
  const activeView = definition.views.find((v) => v.id === viewId);
  const submitterViewId = definition.workflow.stages.find((s) => s.kind === 'draft')?.editable[0]?.viewId;
  const submitterQuestions = (definition.views.find((v) => v.id === submitterViewId)?.questionIds ?? []).map((q) => byId.get(q)).filter((q): q is Question => q !== undefined);

  // ── what happened, in words ──
  const classify = (error: unknown): Problem => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') return { kind: 'changed' };
    return { kind: 'error', title: 'That did not work.', text: f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message };
  };
  const describeError = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') {
      setProblem({ kind: 'changed' });
      return 'This request changed since you opened it. Close this and reload.';
    }
    // One sentence: the reasons, else the field's own sentence, else the message (which then says it alone).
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
  /** The write needs everything typed to be saved first, and the version autosave holds. */
  const settled = async (): Promise<number> => {
    if (!(await auto.flush())) throw new Error('Your answers are not all saved yet. Use Try again beside the save status, then continue.');
    return auto.version();
  };

  // ── the analyst's own answers: private until marked answered ──
  const pending = new Set(view.pendingPublish);
  const isPrivate = (qid: string): boolean => pending.has(qid) || typed.has(qid);
  const inView = (qid: string): boolean => activeView?.questionIds.includes(qid) ?? false;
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
      setNotPublished(stillPrivate.length > 0 ? `${stillPrivate.length === 1 ? 'One answer is' : `${stillPrivate.length} answers are`} still not visible to the submitter. The server did not publish ${stillPrivate.length === 1 ? 'it' : 'them'}. Change the answer, then mark it answered again.` : null);
    });

  const questionFooter = (q: Question) => {
    if (!inView(q.id) || !isAnswered(auto.answers[q.id])) return null;
    return isPrivate(q.id) ? (
      <div className={styles.footer}>
        <span>Not yet visible to the submitter</span>
        <AppButton variant="ghost" aria-label={`Mark answered: ${q.label}`} onClick={() => void markAnswered([q.id])}>
          Mark answered
        </AppButton>
      </div>
    ) : (
      <div className={styles.footer}>
        <span>Visible to the submitter</span>
      </div>
    );
  };

  // ── carried-forward proposals ──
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

  // ── steps, routing, flags, undo, assignment ──
  const routing = view.routing;
  const routingHolds = routing.confirmation.state === 'confirmed' && routing.determined ? [] : routing.confirmation.state === 'confirmed' ? ['Routing is not decided for every domain yet.'] : routing.confirmation.reasons;
  const runStep = async (a: { transitionId: string; label: string }, reason: string | undefined): Promise<void> => {
    const expectedVersion = await settled();
    const res = await actions.step.mutateAsync({ transitionId: a.transitionId, expectedVersion, ...(reason ? { reason } : {}) });
    auto.setVersion(res.submission.version);
    onStep(a.label);
  };
  const openFlags = view.misrouteFlags.filter((f) => f.status === 'open');
  const assignedName = view.assignee?.name;

  /**
   * The tab registry. The work (the answers) is always there; the other tabs appear only when they have something to do:
   * "IT domain needs" when the request has door requirements, "Summary" and "Follow-ups" when the definition turns that
   * AI help on in this stage. With only the work, there are no tabs at all.
   */
  const aiOn = (kind: 'committeeSummary' | 'followUps'): boolean => definition.aiTasks.some((t) => t.kind === kind && t.stages.includes(view.stage.id));
  const withTabs = (work: ReactNode): ReactNode => {
    const extra: AppTab[] = [];
    if (doors.data && doorCount > 0) {
      extra.push({
        id: 'doors',
        label: 'IT domain needs',
        note: `(${doors.data.requirements.filter((r) => r.applicable).length})`,
        panel: (
          <DoorWork
            submissionId={id}
            requestName={requestName}
            overview={doors.data}
            definition={definition}
            requestAnswers={record.answers}
            extras={{ title: record.title, ...(record.reference ? { reference: record.reference } : {}) }}
            reference={record.reference}
            requestTitle={record.title}
            sample={sampleData}
            facts={routing.facts}
            phiWarning={me.data?.capabilities.phiWarning ?? true}
          />
        ),
      });
    }
    if (aiOn('committeeSummary')) extra.push({ id: 'summary', label: 'Summary', panel: <AppCommitteeSummary submissionId={id} requestName={requestName} /> });
    if (aiOn('followUps')) {
      extra.push({
        id: 'followUps',
        label: 'Follow-ups',
        panel: (
          <AppFollowUps
            submissionId={id}
            requestName={requestName}
            onSend={async (followUpIds, reason) => {
              const expectedVersion = await settled();
              const res = await actions.step.mutateAsync({ transitionId: 'requestInfo', expectedVersion, reason, followUpIds });
              auto.setVersion(res.submission.version);
              onStep('Request more information');
            }}
          />
        ),
      });
    }
    // Always the same wrapper: the form stays mounted (focus and typing kept) when tabs appear or go. With only the work there is no tab list.
    return <AppTabs label="Request work" selected={tab} onSelect={setTab} hideWhenSingle tabs={[{ id: 'work', label: 'Answers', panel: work }, ...extra]} />;
  };

  // A view whose questions are all door questions is never filled in here (door answers live in the doors store): leave it out.
  const allDoor = (v: { questionIds: readonly string[] }): boolean => v.questionIds.length > 0 && v.questionIds.every((q) => byId.get(q)?.scope === 'door');
  const readOnlyViews = definition.views.filter((v) => v.id !== submitterViewId && !editable.includes(v.id) && !allDoor(v));
  // A view nobody has answered and nobody can fill in now is not a disclosure to open: it is named once in a line (D-77, closes O-14).
  const viewQuestions = (v: { questionIds: readonly string[] }): Question[] => v.questionIds.map((q) => byId.get(q)).filter((q): q is Question => q !== undefined);
  const hasAnswers = (v: { questionIds: readonly string[] }): boolean => viewQuestions(v).some((q) => isAnswered(record.answers[q.id]));
  const filledViews = readOnlyViews.filter(hasAnswers);
  const emptyViews = readOnlyViews.filter((v) => !hasAnswers(v));
  const nothingEditable = !(viewId && activeView);
  const requestText = (
    <AppAnswerList questions={submitterQuestions} answers={record.answers} empty="The submitter has not answered anything." />
  );

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <AppPageTitle
          title={record.title || 'Untitled idea'}
          number={record.reference}
          badge={<AppBadge variant="info">{view.stage.label}</AppBadge>}
          back={{ to: '/', label: 'Work queue', onClick: backToQueue }}
          travelId={id}
          focus={lastStep === null}
        />
        {['domainReview', 'governance', 'decided'].includes(view.stage.id) ? <AppLink to={`/submissions/${id}/governance`}>Sign-offs and governance</AppLink> : null}
        <div className={styles.line}>
          <span>
            {assignedName ? (view.assignedToMe ? 'Assigned to you' : `Assigned to ${assignedName}`) : 'Not assigned'}
            {view.assignedToMe ? null : (
              <>
                {' '}
                <AppButton
                  variant="ghost"
                  aria-label={`Assign to me, ${requestName}`}
                  disabledFocusable={actions.assignToMe.isPending}
                  onClick={() =>
                    void run(async () => {
                      const oid = me.data?.oid;
                      if (!oid) throw new Error('We could not tell who you are.');
                      const res = await actions.assignToMe.mutateAsync({ oid, expectedVersion: await settled() });
                      auto.setVersion(res.version);
                    })
                  }
                >
                  Assign to me
                </AppButton>
              </>
            )}
          </span>
          <span className={styles.muted}>{`Submitted by ${record.submitter.name}`}</span>
          {me.data && isAdmin(me.data.roles) ? (
            <AppButton variant="ghost" aria-label={`Move ${requestName} to another version`} onClick={() => setMoveDialog(true)}>
              Move to another version…
            </AppButton>
          ) : null}
          {auto.status.kind === 'idle' ? null : <AppSaveStatus status={auto.status} onRetry={auto.retry} />}
        </div>
        <AppStaffRequestExport
          submission={exported}
          definition={definition}
          stageLabel={view.stage.label}
          assignee={assignedName}
          routing={routing}
          doors={doors.data}
          typeLabel={types.data?.find((t) => t.id === definition.typeId)?.label ?? definition.typeId}
          sample={sampleData}
        />
        {nothingEditable ? null : <span className={styles.muted}>Your answers are saved as you go and stay private to the team until you mark them answered. The submitter sees only the answers you mark.</span>}
      </div>

      <div role="status" aria-live="polite">
        {dismissedNote ? <span className={styles.muted}>{dismissedNote}</span> : null}
        {notPublished ? (
          <AppMessageBar intent="warning" title="Not published">
            {notPublished}
          </AppMessageBar>
        ) : null}
      </div>
      {problem?.kind === 'changed' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="This request changed. Reload to see what is new.">
            Someone else changed it after you opened it. Nothing you did was lost, and nothing was done twice.{' '}
            <AppButton
              variant="secondary"
              onClick={() => {
                setProblem(null);
                void actions.reload().then(onReload);
              }}
            >
              Reload
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {problem?.kind === 'error' ? (
        <div role="alert">
          <AppMessageBar intent="error" title={problem.title}>
            {problem.text}
          </AppMessageBar>
        </div>
      ) : null}

      {openFlags.map((f) => (
        <div key={f.id} role="group" aria-label={`Misroute flag: ${f.domainLabel}`}>
          <AppMessageBar intent="warning" title={`${f.domainLabel} was flagged as misrouted by ${f.by.name}.`}>
            {`"${f.reason}" Governance waits until you decide.`}
            <div className={styles.flagActions}>
              <AppButton variant="secondary" onClick={() => setFlagDialog({ flag: f, resolution: 'keep' })}>{`Keep ${f.domainLabel}…`}</AppButton>
              <AppButton variant="secondary" onClick={() => setFlagDialog({ flag: f, resolution: 'remove' })}>{`Remove ${f.domainLabel}…`}</AppButton>
            </div>
          </AppMessageBar>
        </div>
      ))}

      {view.undo.available ? (
        <AppMessageBar intent="info" title={`You can undo "${view.undo.label ?? 'your last step'}" until something else happens on this request.`}>
          <AppButton variant="secondary" onClick={() => setUndoDialog(true)}>
            {`Undo ${view.undo.label ?? 'last step'}…`}
          </AppButton>
        </AppMessageBar>
      ) : lastStep && view.undo.reasons.length > 0 ? (
        <AppMessageBar intent="info" title={`You took the step "${lastStep}".`}>
          {view.undo.reasons.join(' ')}
        </AppMessageBar>
      ) : null}

      <div className={styles.columns}>
        <div className={styles.main}>
          {withTabs(
            <>
          {editable.length > 1 ? (
            <nav aria-label="Forms for this stage">
              <ul className={styles.tabs}>
                {editable.map((v) => (
                  <li key={v}>
                    <AppButton
                      variant="secondary"
                      aria-current={v === viewId ? 'true' : undefined}
                      onClick={() =>
                        void run(async () => {
                          await settled();
                          setViewId(v);
                        })
                      }
                    >
                      {definition.views.find((x) => x.id === v)?.title ?? v}
                    </AppButton>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <AppCarriedForward items={carried} questions={definition.questions} busy={actions.confirmCarried.isPending} onConfirm={(items) => void confirmCarried(items)} />

          {viewId && activeView ? (
            <>
              <SaveProblems auto={auto} />
              {visiblePending.length > 0 ? (
                <div className={styles.answerNote}>
                  <span>{`${visiblePending.length === 1 ? '1 answer is' : `${visiblePending.length} answers are`} not yet visible to the submitter.`}</span>
                  <AppButton variant="secondary" disabledFocusable={actions.commitAnswers.isPending} onClick={() => void markAnswered(visiblePending)}>
                    Mark all answered
                  </AppButton>
                </div>
              ) : null}
              <AppFormRenderer
                key={viewId}
                definition={formDefinition}
                viewId={viewId}
                answers={auto.answers}
                fieldErrors={auto.fieldErrors}
                facts={routing.facts}
                phiWarning={me.data?.capabilities.phiWarning ?? true}
                conflicts={auto.conflicts}
                onResolveConflict={auto.resolveConflict}
                onChange={(qid, value) => {
                  setTyped((t) => new Set(t).add(qid));
                  auto.change(qid, value);
                }}
                onBlur={() => void auto.flush()}
                questionFooter={questionFooter}
              />
            </>
          ) : (
            <>
              <AppPanel title="The request">{requestText}</AppPanel>
              {readOnlyViews.length > 0 ? (
                <AppPanel title="Answers so far">
                  <span className={styles.muted}>No answers can be changed while the request is in this stage.</span>
                  {filledViews.map((v) => (
                    <AppDisclosure key={v.id} title={v.title}>
                      <AppAnswerList questions={viewQuestions(v)} answers={record.answers} />
                    </AppDisclosure>
                  ))}
                  {emptyViews.length > 0 ? <span className={styles.muted}>{`Nothing yet in: ${emptyViews.map((v) => v.title).join(', ')}.`}</span> : null}
                </AppPanel>
              ) : (
                <span className={styles.muted}>No answers can be changed while the request is in this stage.</span>
              )}
            </>
          )}
            </>,
          )}
        </div>

        <aside className={styles.rail} aria-label="Next steps, routing, the submitter's answers and files">
          <AppWorkspaceSteps
            requestName={requestName}
            governanceHref={`/submissions/${id}/governance`}
            actions={submission.actions}
            extraBlocked={{ sendToDomains: routingHolds }}
            transitions={definition.workflow.transitions}
            onRun={runStep}
            describeError={describeError}
            onDirectError={(error) => setProblem(classify(error))}
          />
          <AppKeptChecks
            checks={view.keptChecks ?? []}
            canChangeRouting={routing.canAdd ?? routing.canChange}
            onAdd={(domain, questionId, opener) => {
              addFromCheck.current = { domain, questionId };
              setAddRequest((a) => ({ domain, token: (a?.token ?? 0) + 1, opener }));
            }}
            onChangeRouting={() => routingRef.current?.focus()}
            describeError={describeError}
            onDismiss={async (questionId) => {
              const label = view.keptChecks?.find((k) => k.questionId === questionId)?.questionLabel ?? 'the answer';
              followDismiss((await actions.dismissKeptCheck.mutateAsync(questionId)).version);
              setDismissedNote(`Dismissed: the check for \u201c${label}\u201d.`);
              // The line is gone, and so may be the whole panel: keep keyboard focus in a stable place beside it.
              routingRef.current?.focus();
            }}
          />
          <div ref={routingRef} tabIndex={-1}>
          <AppRoutingPanel
            addRequest={addRequest}
            routing={routing}
            aiCheck={view.aiRoutingCheck}
            requestName={requestName}
            flaggedDomains={new Set(openFlags.map((f) => f.domain))}
            describeError={describeError}
            onDecide={async (domain, kind, routed, reason) => {
              const expectedVersion = await settled();
              const res = await actions.decideRouting.mutateAsync({ domain, body: { kind, routed, reason, expectedVersion } });
              auto.setVersion(res.version);
            }}
            onAdd={async (domains, reason) => {
              const expectedVersion = await settled();
              const res = await actions.addRouting.mutateAsync({ domains, reason, expectedVersion });
              auto.setVersion(res.version);
              // Adding the domain a kept check offered closes that check in the same act (A10). The add already happened and stays.
              const from = addFromCheck.current;
              if (from && domains.includes(from.domain)) {
                addFromCheck.current = null;
                const label = routing.rows.find((r) => r.domain === from.domain)?.label ?? from.domain;
                try {
                  followDismiss((await actions.dismissKeptCheck.mutateAsync(from.questionId)).version);
                  setDismissedNote(`${label} added. This check is closed.`);
                } catch {
                  setDismissedNote(`${label} added. The check could not be closed: use Dismiss beside it.`);
                }
                routingRef.current?.focus();
              }
            }}
            onClear={async (domain, kind, reason) => {
              const expectedVersion = await settled();
              const res = await actions.clearRouting.mutateAsync({ domain, body: { kind, reason, expectedVersion } });
              auto.setVersion(res.version);
            }}
            onConfirm={async () => {
              const res = await actions.confirmRouting.mutateAsync(await settled());
              auto.setVersion(res.version);
            }}
          />
          </div>
          {retrievalApplies(definition) ? <AppSimilarRequests submissionId={id} /> : null}
          {nothingEditable ? null : <AppPanel title="What the submitter said">{requestText}</AppPanel>}
          <AppFilesDisclosure submissionId={id} requestName={requestName} audienceNote="The submitter will see this file." />
        </aside>
      </div>

      {flagDialog ? (
        <AppReasonDialog
          title={`${flagDialog.resolution === 'keep' ? 'Keep' : 'Remove'} ${flagDialog.flag.domainLabel}: ${requestName}`}
          intro={
            <p style={{ margin: 0 }}>
              {flagDialog.resolution === 'keep'
                ? `${flagDialog.flag.domainLabel} stays on this request and the flag is closed with your reason.`
                : `${flagDialog.flag.domainLabel} is taken off this request and the flag is closed with your reason.`}
            </p>
          }
          reasonLabel="Your reason"
          confirmLabel={`${flagDialog.resolution === 'keep' ? 'Keep' : 'Remove'} ${flagDialog.flag.domainLabel} on ${requestName}`}
          describeError={describeError}
          onCancel={() => setFlagDialog(null)}
          onConfirm={async (reason) => {
            const expectedVersion = await settled();
            const res = await actions.resolveFlag.mutateAsync({ flagId: flagDialog.flag.id, body: { resolution: flagDialog.resolution, reason, expectedVersion } });
            auto.setVersion(res.version);
            setFlagDialog(null);
          }}
        />
      ) : null}

      {moveDialog ? (
        <MoveVersionDialog
          submissionId={id}
          typeId={record.typeId}
          requestName={requestName}
          currentVersion={submission.definitionVersion}
          expectedVersion={auto.version()}
          definition={definition}
          onClose={(moved) => {
            setMoveDialog(false);
            if (moved) void qc.invalidateQueries({ queryKey: ['workspace'] }).then(() => onReload());
          }}
        />
      ) : null}

      {undoDialog ? (
        <AppReasonDialog
          title={`Undo ${view.undo.label ?? 'your last step'}: ${requestName}`}
          intro={<p style={{ margin: 0 }}>The submitter may already have seen what you did. They will also see that it was undone, and your reason. Nothing is erased: the history keeps both.</p>}
          reasonLabel="Why are you undoing it?"
          confirmLabel={`Undo ${view.undo.label ?? 'last step'} ${requestName}`}
          variant="danger"
          describeError={describeError}
          onCancel={() => setUndoDialog(false)}
          onConfirm={async (reason) => {
            const expectedVersion = await settled();
            const res = await actions.undo.mutateAsync({ reason, expectedVersion });
            auto.setVersion(res.version);
            onStep(`${view.undo.label ?? 'last step'} (undone)`);
            setUndoDialog(false);
          }}
        />
      ) : null}
    </div>
  );
}
