/**
 * DoorWork: the IT domain work on one request, composed from the parts: the checklist, and inside each requirement
 * its own work area (questions, the outside form, the produced document) and the waive dialog. The analyst
 * workspace, the reviewer's page and the submitter's request page all use it; what each may do comes from the server's
 * `actions`. A required document is a slot where the file is added and tagged with its kind (D16).
 */
import type { DoorRequirementView, DoorsOverview } from '@intake/shared/api/doors';
import type { SubmitterDoorRequirement } from '@intake/shared/api/types';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import type { DocumentKind } from '@intake/shared/definitions/doors';
import type { DocumentExtras } from '@intake/shared/engine/doors/index';
import { useEffect, useMemo, useState } from 'react';
import { AppDomainBrief, AppDraftContextLine, AppPastComparisons } from '../ai/brief/index.ts';
import { useEvidence } from '../evidence/index.ts';
import { DOORS_QUERY_KEY, DOOR_DRAFTS_QUERY_KEY, useDoorActions, useDoorDrafts, useDoorJob, useDoorSnapshot, useDoorSnapshots } from '../../hooks/queries/useDoors.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { AppMessageBar } from '../common/index.ts';
import type { FormDefinition } from '../renderer/types.ts';
import { isAnswerLost } from '../reviewer/answerLost.ts';
import type { AppAiTaskState } from '../submission/AppAiTaskStatus.tsx';
import { AppDoorChecklist } from './AppDoorChecklist.tsx';
import { AppDocumentSlot } from './AppDocumentSlot.tsx';
import { AppDoorQuestions } from './AppDoorQuestions.tsx';
import { AppExternalFormTracker } from './AppExternalFormTracker.tsx';
import { AppProducedDocument } from './AppProducedDocument.tsx';
import { AppWaiveDialog } from './AppWaiveDialog.tsx';
import { useQueryClient } from '@tanstack/react-query';

export interface DoorWorkProps {
  submissionId: string;
  requestName: string;
  overview: DoorsOverview;
  /** Staff pass the whole definition; a submitter the part they are sent (only the requirements they work on or may read). */
  definition: FormDefinition & {
    doorRequirements?: SubmitterDoorRequirement[] | undefined;
    /** The kinds of document the requirements use (a required document names its kind). */
    documentKinds?: DocumentKind[] | undefined;
    /** Says what the person who handles the request is called on this type. */
    workflow?: { routingConfirmation?: 'required' | 'none' | undefined } | undefined;
  };
  /** The request's own answers (shown as earlier answers, read by the copy panel and the document). */
  requestAnswers: Readonly<Record<QuestionId, AnswerValue>>;
  extras?: DocumentExtras | undefined;
  facts?: Readonly<Record<string, string | number | boolean | undefined>> | undefined;
  phiWarning?: boolean | undefined;
  blockedReasons?: readonly string[] | undefined;
  /**
   * Whether `blockedReasons` is also said as a warning above the list. Default 'none': a page with a sign-off control says it
   * once, beside that control. Give 'top' where no such control exists.
   */
  blockedSummary?: 'top' | 'none' | undefined;
  headingLevel?: 2 | 3 | 4 | undefined;
  /** As on the checklist: whether each "Work on" section starts open. */
  workStartsOpen?: boolean | undefined;
  /** For "Download as PDF" on an issued document: the request's reference number and title, and whether its data is sample data. */
  reference?: string | undefined;
  requestTitle?: string | undefined;
  sample?: boolean | undefined;
  /** The IT domain's name for the context line ("past requests Security reviewed"); without it the line says "this IT domain". */
  domainLabel?: string | undefined;
  /**
   * Given only by a page whose sign-off note can be edited now (the domain reviewer's page): the brief and comparison notes then
   * offer "Add to my sign-off note", which hands their text here. It never signs off and never saves.
   */
  onAddToSignOffNote?: ((text: string) => void) | undefined;
  /**
   * `desk`, the review desk's quiet look (ARCH-evidence-desk): the checklist without boxes, and on each AI point of the brief "Show in the request", a
   * sentence when its words are gone (then it cannot be added, and "Draft again" is offered), and how many points were left out.
   * Off by default: the coordinator page and the requester's page draw what they drew before. The brief is below the questions either way.
   */
  look?: 'desk' | undefined;
}

/** What went wrong, in words, for a write on one requirement. */
export function describeDoorError(error: unknown): string {
  const f = toApiFailure(error);
  if (f.code === 'CONFLICT') return 'Someone else changed this just now. Close this, look at what is there now, and try again.';
  return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
}

export function DoorWork(props: DoorWorkProps) {
  const { submissionId, requestName, overview, definition, requestAnswers, blockedReasons, blockedSummary = 'none', headingLevel, workStartsOpen, look } = props;
  const actions = useDoorActions(submissionId);
  const [dialog, setDialog] = useState<{
    r: DoorRequirementView;
    mode: 'waive' | 'unwaive';
  } | null>(null);
  const requirement = (rid: string): SubmitterDoorRequirement | undefined => definition.doorRequirements?.find((d) => d.id === rid);

  const renderWork = (r: DoorRequirementView) => {
    const def = requirement(r.requirementId);
    if (r.kind === 'questions' && r.viewId !== undefined) return <QuestionsWork {...props} r={r} viewId={r.viewId} />;
    if (r.kind === 'externalForm' && def?.kind === 'externalForm') {
      return (
        <AppExternalFormTracker
          requirement={r}
          form={def}
          questions={definition.questions}
          answers={{ ...requestAnswers, ...overview.answers }}
          describeError={describeDoorError}
          // The version the fields were filled from, not the latest one read: a colleague's change is then a conflict, never overwritten.
          onSave={async (body, expectedVersion) => {
            await actions.updateExternalForm.mutateAsync({
              rid: r.requirementId,
              body: { ...body, expectedVersion },
            });
          }}
        />
      );
    }
    if (r.kind === 'producedDocument' && def?.kind === 'producedDocument') return <DocumentWork {...props} r={r} template={def.template} />;
    if (r.kind === 'requiredDocument' && def?.kind === 'requiredDocument') return <SlotWork {...props} r={r} kindId={def.documentKindId} minFiles={def.minFiles} />;
    return <p style={{ margin: 0 }}>{`Your ${definition.workflow?.routingConfirmation === 'none' ? 'intake coordinator' : 'analyst'} works on this with you.`}</p>;
  };

  return (
    <>
      <AppDoorChecklist
        requirements={overview.requirements}
        renderWork={renderWork}
        onWaive={(r, mode) => setDialog({ r, mode })}
        blockedReasons={blockedReasons}
        blockedSummary={blockedSummary}
        headingLevel={headingLevel}
        workStartsOpen={workStartsOpen}
        flat={look === 'desk' ? true : undefined}
        hidePurpose={
          look === 'desk'
            ? // One question: the question itself says what is asked, so the sentence above it is not said again.
              (r) => r.kind === 'questions' && definition.views.find((v) => v.id === r.viewId)?.questionIds.length === 1
            : undefined
        }
      />
      {dialog ? (
        <AppWaiveDialog
          mode={dialog.mode}
          requirementLabel={dialog.r.label}
          requestName={requestName}
          describeError={describeDoorError}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            // The requirement as it is now (it is read again after a conflict), not as it was when the dialog opened.
            const now = overview.requirements.find((x) => x.requirementId === dialog.r.requirementId) ?? dialog.r;
            const body = { reason, expectedVersion: now.version };
            if (dialog.mode === 'waive')
              await actions.waive.mutateAsync({
                rid: dialog.r.requirementId,
                body,
              });
            else
              await actions.unwaive.mutateAsync({
                rid: dialog.r.requirementId,
                body,
              });
            setDialog(null);
          }}
        />
      ) : null}
    </>
  );
}

function QuestionsWork({
  submissionId,
  overview,
  definition,
  requestAnswers,
  facts,
  phiWarning,
  r,
  viewId,
  domainLabel,
  onAddToSignOffNote,
  look,
}: DoorWorkProps & { r: DoorRequirementView; viewId: string }) {
  const actions = useDoorActions(submissionId);
  const qc = useQueryClient();
  const evidence = useEvidence();
  const hasAi = r.actions.aiDraft !== undefined;
  // One object until the answers change: the questions compare it to know when the server's answers moved.
  const shownAnswers = useMemo(() => ({ ...requestAnswers, ...overview.answers }), [requestAnswers, overview.answers]);
  const drafts = useDoorDrafts(submissionId, hasAi);
  const [jobId, setJobId] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [dismissProblem, setDismissProblem] = useState<string | null>(null);
  const job = useDoorJob(submissionId, jobId);
  const mine = (drafts.data ?? []).filter((s) => s.requirementId === r.requirementId && s.status === 'pending');
  // Only drafted answers are counted as "ready to check"; brief points and comparisons are shown apart and are never answers.
  const pending = mine.filter((s) => s.kind === undefined).length;
  const ofThisRequirement = (drafts.data ?? []).filter((s) => s.requirementId === r.requirementId);
  const answersFound = ofThisRequirement.filter((s) => s.kind === undefined).length;
  // Brief points and comparisons of the same run, decided or not: they decide what "no answer" says, not the count.
  const extras = ofThisRequirement.filter((s) => s.kind !== undefined).length;
  // A finished draft changes what it was made from (the context line), so the overview is read again once.
  const finished = job.data?.status === 'succeeded';
  useEffect(() => {
    if (finished) void qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(submissionId) });
  }, [finished, qc, submissionId]);
  let task: AppAiTaskState = { state: 'notStarted' };
  if (failure) task = { state: 'failed', cause: failure };
  else if (jobId !== undefined && (job.data === undefined || job.data.status === 'queued' || job.data.status === 'running')) task = { state: 'working' };
  else if (job.data?.status === 'failed')
    task = {
      state: 'failed',
      cause: job.data.cause ?? 'The AI draft could not be made.',
    };
  else if (job.data?.status === 'succeeded') task = { state: 'done', count: pending, found: answersFound, extras };

  const context = r.draftContext;
  const openTo = (rid: string): string => `/submissions/${encodeURIComponent(rid)}/domains/${encodeURIComponent(r.domain)}`;
  // Shown after a draft has run, not while one is working or after it failed (then the existing status says so).
  // On the desk also only once a draft has been made (now, or before): before that, "Drafted from this request only" and "The AI had no points"
  // would say what has not happened.
  const draftMade = task.state === 'done' || ofThisRequirement.length > 0;
  const showDraftExtras = hasAi && context !== undefined && task.state !== 'working' && task.state !== 'failed' && (look !== 'desk' || draftMade);
  const briefItems = mine.flatMap((s) => (s.kind === 'brief' ? [{ id: s.id, text: s.text ?? '', quote: s.quote, quoteLabel: s.quoteLabel, quoteQuestionId: s.quoteQuestionId }] : []));
  const comparisons = mine.flatMap((s) =>
    s.kind === 'comparison'
      ? [
          {
            id: s.id,
            requestId: s.requestId ?? '',
            point: s.point ?? '',
            quoteHere: s.quoteHere,
            quoteThere: s.quoteThere ?? '',
            quoteHereLabel: s.quoteHereLabel,
            quoteThereLabel: s.quoteThereLabel,
            quoteHereQuestionId: s.quoteHereQuestionId,
          },
        ]
      : [],
  );

  // Asking again retires every point of the earlier draft, so a claim of that draft that is being shown in the request no longer exists.
  const requestDraft = (): void => {
    const shownClaim = evidence?.active?.claimId;
    if (evidence !== null && shownClaim !== undefined && (drafts.data ?? []).some((x) => x.id === shownClaim)) evidence.clear();
    setFailure(null);
    setJobId(undefined);
    actions.requestAiDraft.mutate(r.requirementId, {
      onSuccess: (res) => setJobId(res.jobId),
      onError: (error) => setFailure(toApiFailure(error).message),
    });
  };
  const desk = look === 'desk';
  // "Draft again" only where the main button would be allowed to ask.
  const draftAgain = desk && r.actions.aiDraft?.allowed === true ? requestDraft : undefined;

  return (
    <>
      <AppDoorQuestions
        look={look}
        requirement={r}
        definition={definition}
        viewId={viewId}
        answers={shownAnswers}
        answerRevs={overview.answerRevs}
        audience={overview.audience}
        facts={facts}
        phiWarning={phiWarning}
        onSave={(body) =>
          actions.saveAnswers.mutateAsync({
            requirementId: r.requirementId,
            ...body,
          })
        }
        onReload={async () => actions.reload()}
        ai={
          hasAi
            ? {
                suggestions: drafts.data ?? [],
                task,
                onRequest: requestDraft,
                onDecide: async (sid, body) => {
                  const res = await actions.decideSuggestion.mutateAsync({
                    rid: r.requirementId,
                    sid,
                    body,
                  });
                  await qc.invalidateQueries({
                    queryKey: DOOR_DRAFTS_QUERY_KEY(submissionId),
                  });
                  return res;
                },
              }
            : undefined
        }
      />
      {/* Below the questions: a finished brief never pushes the box someone is typing in. */}
      {showDraftExtras ? (
        <>
          <AppDraftContextLine context={context} domainLabel={domainLabel ?? 'this IT domain'} openTo={openTo} look={look} />
          <AppDomainBrief
            items={briefItems}
            onAddToSignOffNote={onAddToSignOffNote}
            look={look}
            onDraftAgain={draftAgain}
            // Saved as a dismissed suggestion; a refusal is said here with its reason (the point returns on the next read), a lost answer by the page.
            onDismiss={(sid) => {
              setDismissProblem(null);
              void actions.decideSuggestion
                .mutateAsync({ rid: r.requirementId, sid, body: { decision: 'reject' } })
                .then(() => qc.invalidateQueries({ queryKey: DOOR_DRAFTS_QUERY_KEY(submissionId) }))
                .catch((error: unknown) => setDismissProblem(isAnswerLost(error) ? null : describeDoorError(error)));
            }}
          />
          {dismissProblem ? (
            <div role="alert">
              <AppMessageBar intent="error" title="That point was not dismissed.">
                {dismissProblem}
              </AppMessageBar>
            </div>
          ) : null}
          <AppPastComparisons items={comparisons} refs={context.refs} openTo={openTo} onAddToSignOffNote={onAddToSignOffNote} look={look} onDraftAgain={draftAgain} />
        </>
      ) : null}
    </>
  );
}

function DocumentWork({
  submissionId,
  overview,
  definition,
  requestAnswers,
  extras,
  reference,
  requestTitle,
  sample,
  r,
  template,
}: DoorWorkProps & {
  r: DoorRequirementView;
  template: Extract<SubmitterDoorRequirement, { kind: 'producedDocument' }>['template'];
}) {
  const actions = useDoorActions(submissionId);
  const versions = useDoorSnapshots(submissionId, r.requirementId, true);
  const [seq, setSeq] = useState<number | undefined>();
  const shown = useDoorSnapshot(submissionId, r.requirementId, seq);
  const me = useMe();
  return (
    <AppProducedDocument
      requirement={r}
      template={template}
      questions={definition.questions}
      answers={{ ...requestAnswers, ...overview.answers }}
      extras={extras ?? {}}
      versions={versions.data?.items ?? []}
      shown={shown.data?.snapshot}
      onShowVersion={setSeq}
      describeError={describeDoorError}
      exportContext={
        me.data
          ? {
              submissionId,
              reference,
              requestTitle,
              sample: sample === true,
              exportedBy: me.data.name,
            }
          : undefined
      }
      onIssue={async (expectedSeq) => {
        const res = await actions.issue.mutateAsync({
          rid: r.requirementId,
          body: { expectedSeq },
        });
        setSeq(res.snapshot.seq);
      }}
    />
  );
}

/** A required document's slot: the files of its kind, adding one, and the fallback of recording where it is kept. */
function SlotWork({
  submissionId,
  requestName,
  definition,
  r,
  kindId,
  minFiles,
}: DoorWorkProps & {
  r: DoorRequirementView;
  kindId: string;
  minFiles: number;
}) {
  const actions = useDoorActions(submissionId);
  const kind = definition.documentKinds?.find((k) => k.id === kindId);
  const sharedWith = (definition.doorRequirements ?? []).flatMap((x) =>
    x.kind === 'requiredDocument' && x.status === 'active' && x.documentKindId === kindId && x.id !== r.requirementId ? [x.label] : [],
  );
  return (
    <AppDocumentSlot
      submissionId={submissionId}
      requestName={requestName}
      requirement={r}
      kindId={kindId}
      kind={
        kind
          ? {
              id: kind.id,
              label: kind.label,
              description: kind.description,
              acceptedExtensions: kind.acceptedExtensions,
            }
          : undefined
      }
      minFiles={minFiles}
      sharedWith={sharedWith}
      describeError={describeDoorError}
      onRecordKept={async (location, reason) => {
        await actions.recordElsewhere.mutateAsync({
          rid: r.requirementId,
          body: { location, reason, expectedVersion: r.version },
        });
      }}
    />
  );
}
