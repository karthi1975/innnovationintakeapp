/**
 * The coordinator's page for one request (ARCH-all-screens screen 2; D-22, D-25, D-41, D-45, D-46). One screen, one job: what is to be
 * done next with this request, and the one button that does it.
 *   Left (2/5)   the request, with short or full questions, where words can be marked;
 *   Right (3/5)  what to settle first, the stage's form where it has one, the IT domains with why, who has them and what they said, add one;
 *   Foot         the one strong action and the sentence beside it (`useDeskStep`), the quiet steps, undo; a step that needs a reason opens in place;
 *   Corner       "Details": similar requests, files, other actions (the PDF, back, move to another version).
 * One column below 1024 x 660, in the same order. Who sees what is said once: an answer is private until it is marked answered (D-25, D-41).
 * The page holds ONE open step (ADR-S6) in `useCoordinatorDesk`; `Workspace` wraps it in one `UnsavedGuard` (ADR-S7).
 * HCI: Perceptibility (stage, owner, save status, privacy), Constraints (a blocked step says why, beside the button), Tolerance (undo, a
 * reason for every consequential step), Learned helplessness (a stale request says so and offers Reload).
 */
import { makeStyles } from '@fluentui/react-components';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { WorkspaceView } from '@intake/shared/api/workspace';
import type { Definition, Question } from '@intake/shared/definitions/types';
import { useMemo, useRef, useState } from 'react';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppInlineButton, AppSectionBoundary } from '../../components/common/index.ts';
import { AppRequestPane, AppDetailsCorner } from '../../components/request/index.ts';
import { AppReviewDesk } from '../../components/layout/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { AppSaveStatus } from '../../components/layout/AppSaveStatus.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { MoveVersionDialog } from '../../components/admin/MoveVersionDialog.tsx';
import { AppStaffRequestExport } from '../../components/export/index.ts';
import { EvidenceProvider, RequestTextProvider, requestAnswers } from '../../components/evidence/index.ts';
import { AppSimilarRequests, retrievalApplies } from '../../components/similar/index.ts';
import { dayWords } from '../../components/common/dates.ts';
import { useSimilar } from '../../hooks/queries/useSimilar.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { isAdmin } from '../../hooks/queries/useMe.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { useBackToList } from '../../hooks/useBackToList.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { AppStepFoot, detailsRefusal, detailsSaid, stepKey } from './AppStepFoot.tsx';
import { OtherActions } from './OtherActions.tsx';
import { StaffHistory } from './StaffHistory.tsx';
import { WorkPane } from './WorkPane.tsx';
import { deskStep } from './useDeskStep.ts';
import { useCoordinatorDesk } from './useCoordinatorDesk.ts';
import { FootNotice } from './FootNotice.tsx';
import { useAssignFocus } from './useAssignFocus.ts';
import { StepWordsContext } from '../../components/reviewer/index.ts';
import type { StepWords } from '../../components/reviewer/index.ts';
import type { OpenStep } from './useCoordinatorDesk.ts';
import { WorkspaceReadAgain } from './WorkspaceReadAgain.tsx';

export interface WorkspaceLoadedProps {
  submission: StaffSubmissionResponse;
  view: WorkspaceView;
  definition: Definition;
  lastStep: string | null;
  onStep: (label: string | null) => void;
  onReload: () => void;
  words: StepWords<OpenStep>;
}

const useStyles = makeStyles({
  // In two panes the page is as tall as the window under the header, and the desk takes what the title leaves.
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
  header: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  push: { marginLeft: 'auto' },
  muted: { color: brand.slateGray },
  badges: { display: 'inline-flex', alignItems: 'center', columnGap: density.gap.inline },
  side: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
});

/** What a step that was just taken says: the person's own step, said once, where the page lands. */
function doneWords(label: string): string {
  if (label.endsWith('(undone)')) return `${label.replace(' (undone)', '')} was undone.`;
  return `${label}: done.`;
}

export function WorkspaceLoaded({ submission, view, definition, lastStep, onStep, onReload, words }: WorkspaceLoadedProps) {
  const styles = useStyles();
  const d = useCoordinatorDesk({ submission, view, definition, onStep, onReload, words });
  const { record, id, me } = d;
  const requestName = record.reference ?? (record.title || 'this request');
  usePageTitle({ request: record.reference, page: 'Request' });
  const backToQueue = useBackToList(id, '/');
  const types = useTypes();
  const doors = useDoorsOverview(id);
  const detailsRef = useRef<HTMLButtonElement>(null);
  const [assignedLine, pressAssign] = useAssignFocus(view.assignedToMe, d.assignToMe);
  const [moveOpen, setMoveOpen] = useState(false);
  const [toggleSlot, setToggleSlot] = useState<HTMLElement | null>(null);
  const sampleData = definition.rubrics.some((r) => r.status === 'sample');
  const assignedName = view.assignee?.name;
  // The stage's own label may be written for the requester ("Waiting for you"); the line says it for the coordinator.
  const stageDef = definition.workflow.stages.find((x) => x.id === view.stage.id);
  const stageWords = stageDef?.kind === 'active' && stageDef.owner === 'submitter' ? `Waiting for ${record.submitter.name}` : view.stage.label;
  const sent = dayWords(record.createdAt);
  const similar = useSimilar(id, undefined, retrievalApplies(definition));
  const similarWorthALook = (similar.data?.items.length ?? 0) > 0;

  // The request on the left: what the submitter said (the stage's own form is on the right).
  const byId = useMemo(() => new Map(definition.questions.map((q) => [q.id, q] as const)), [definition.questions]);
  const submitterViewId = definition.workflow.stages.find((s) => s.kind === 'draft')?.editable[0]?.viewId;
  const submitterQuestions = (definition.views.find((v) => v.id === submitterViewId)?.questionIds ?? [])
    .map((q) => byId.get(q))
    .filter((q): q is Question => q !== undefined && !(record.title !== '' && record.answers[q.id] === record.title));
  const found = useMemo(() => requestAnswers(submitterQuestions, record.answers), [submitterQuestions, record.answers]);

  const bodyQuestion = definition.questions.find((q) => q.id === 'gov.body');
  const bodies = (bodyQuestion?.options ?? []).map((o) => ({ id: o.id, label: o.label }));
  const step = deskStep({
    stageId: view.stage.id,
    actions: submission.actions,
    view,
    submitterName: record.submitter.name,
    stageSince: record.stageEnteredAt,
    body: bodies.find((b) => b.id === d.body)?.label,
    transitions: definition.workflow.transitions,
  });
  // After a Reload with a step of the Details box open in it, the box opens again on that step.
  const [startInDetails] = useState(() => step.other.some((a) => d.footKey === stepKey(a.transitionId)));

  return (
    <WorkspaceReadAgain id={id} words={words} onReload={onReload}>
      <StepWordsContext.Provider value={words as StepWords}>
        <RequestTextProvider answers={found}>
          <EvidenceProvider>
            <div className={styles.page}>
              <div className={styles.header}>
                <AppPageTitle
                  title={record.title || 'Untitled idea'}
                  number={record.reference}
                  numberUnseen
                  badgeUp
                  line={
                    <>
                      {record.reference ? `${record.reference} \u00B7 ` : ''}
                      {`${record.submitter.name}${sent ? `, ${sent}` : ''} \u00B7 `}
                      <span>{stageWords}</span>
                      {' \u00B7 '}
                      {assignedName ? (
                        <span ref={assignedLine} tabIndex={-1}>
                          {view.assignedToMe ? 'Assigned to you' : `Assigned to ${assignedName}`}
                        </span>
                      ) : null}
                      {assignedName && !view.assignedToMe ? ' \u00B7 ' : null}
                      {view.assignedToMe ? null : (
                        <AppInlineButton aria-label={`Assign to me, ${requestName}`} aria-disabled={d.actions.assignToMe.isPending || undefined} onClick={pressAssign}>
                          Assign to me
                        </AppInlineButton>
                      )}
                      {d.auto.status.kind === 'idle' ? null : (
                        <>
                          {' \u00B7 '}
                          <AppSaveStatus status={d.auto.status} onRetry={d.auto.retry} />
                        </>
                      )}
                    </>
                  }
                  badge={
                    <span className={styles.push}>
                      <AppDetailsCorner buttonRef={detailsRef} quiet mark={similarWorthALook} startOpen={startInDetails} guard={() => detailsSaid(words, step.other, d.footKey)}>
                        {({ close }) => (
                          <>
                            {retrievalApplies(definition) ? <AppSimilarRequests submissionId={id} compact /> : null}
                            <AppFilesDisclosure submissionId={id} requestName={requestName} audienceNote="The submitter will see this file." />
                            <OtherActions
                              steps={step.other}
                              transitions={definition.workflow.transitions}
                              submitterName={record.submitter.name}
                              stageId={view.stage.id}
                              governanceHref={`/submissions/${id}/governance`}
                              open={d.footKey}
                              onOpen={d.setFootKey}
                              onRun={async (a, reason) => {
                                await d.runStep(a, reason);
                                d.setFootKey('none');
                              }}
                              onError={d.stepFailed}
                              mayStart={d.mayStartOther}
                              refused={d.refused ? detailsRefusal(words, step.other, d.footKey) : undefined}
                              onReload={d.reload}
                              describeError={d.describeError}
                              onMove={me.data && isAdmin(me.data.roles) ? () => close(() => setMoveOpen(true)) : undefined}
                            >
                              <AppStaffRequestExport
                                submission={d.exported}
                                definition={definition}
                                stageLabel={view.stage.label}
                                assignee={assignedName}
                                routing={view.routing}
                                doors={doors.data}
                                typeLabel={types.data?.find((t) => t.id === definition.typeId)?.label ?? definition.typeId}
                                sample={sampleData}
                              />
                            </OtherActions>
                            <StaffHistory
                              id={id}
                              words={{
                                stageLabel: (sid) => definition.workflow.stages.find((x) => x.id === sid)?.label ?? sid,
                                domainLabel: (did) => view.routing.rows.find((r) => r.domain === did)?.label ?? did,
                              }}
                            />
                          </>
                        )}
                      </AppDetailsCorner>
                    </span>
                  }
                  back={{ to: '/', label: 'Work queue', onClick: backToQueue }}
                  travelId={id}
                  focus={lastStep === null}
                />
              </div>

              <AppReviewDesk
                fill
                sheet
                workHeadingUnseen
                split={2}
                requestHeading="The request"
                requestAside={<span ref={setToggleSlot} />}
                requestBody={
                  <AppSectionBoundary what="The request">
                    <AppRequestPane
                      groups={[{ id: submitterViewId ?? 'request', title: 'Your request', questions: submitterQuestions }]}
                      answers={record.answers}
                      titleFor={() => 'The request'}
                      heading="The request"
                      empty="The submitter has not answered anything."
                      pairs
                      toggleSlot={toggleSlot}
                    />
                  </AppSectionBoundary>
                }
                workHeading="Your work"
                workBody={
                  <WorkPane
                    d={d}
                    submission={submission}
                    view={view}
                    definition={definition}
                    requestName={requestName}
                    stepDone={lastStep === null ? null : doneWords(lastStep)}
                    phiWarning={me.data?.capabilities.phiWarning ?? true}
                  />
                }
                signOff={
                  <>
                    <FootNotice d={d} view={view} step={step} />
                    <AppStepFoot
                      submitterName={record.submitter.name}
                      step={step}
                      transitions={definition.workflow.transitions}
                      governanceHref={`/submissions/${id}/governance#record`}
                      bodies={bodies}
                      body={d.body}
                      onBody={d.setBody}
                      undo={view.undo}
                      lastStep={lastStep}
                      open={d.footKey}
                      onOpen={d.setFootKey}
                      onRun={async (a, reason, extra) => {
                        await d.runStep(a, reason, extra);
                        d.setFootKey('none');
                      }}
                      onUndo={async (reason) => {
                        await d.undoStep(reason);
                        d.setFootKey('none');
                      }}
                      onError={d.stepFailed}
                      mayStart={d.mayStartOther}
                      describeError={d.describeError}
                      settling={(view.keptChecks?.length ?? 0) + view.misrouteFlags.filter((f) => f.status === 'open').length > 0 || d.routingStep.kind !== 'none'}
                    />
                  </>
                }
              />
              {moveOpen ? (
                <MoveVersionDialog
                  submissionId={id}
                  typeId={record.typeId}
                  requestName={requestName}
                  currentVersion={submission.definitionVersion}
                  expectedVersion={d.auto.version()}
                  definition={definition}
                  onClose={(moved) => {
                    setMoveOpen(false);
                    detailsRef.current?.focus();
                    if (moved) d.reload();
                  }}
                />
              ) : null}
            </div>
          </EvidenceProvider>
        </RequestTextProvider>
      </StepWordsContext.Provider>
    </WorkspaceReadAgain>
  );
}
