/**
 * DoorWork: the IT domain work on one request, composed from the parts: the checklist, and inside each requirement
 * its own work area (questions, the outside form, the produced document) and the waive dialog. The analyst
 * workspace and the submitter's request page both use it; what each may do comes from the server's `actions`.
 * Required documents (an upload slot) are not part of this yet: they show their state and say so.
 */
import type { DoorRequirementView, DoorsOverview } from '@intake/shared/api/doors';
import type { SubmitterDoorRequirement } from '@intake/shared/api/types';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import type { DocumentExtras } from '@intake/shared/engine/doors/index';
import { useState } from 'react';
import { DOOR_DRAFTS_QUERY_KEY, useDoorActions, useDoorDrafts, useDoorJob, useDoorSnapshot, useDoorSnapshots } from '../../hooks/queries/useDoors.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import type { FormDefinition } from '../renderer/types.ts';
import type { AppAiTaskState } from '../submission/AppAiTaskStatus.tsx';
import { AppDoorChecklist } from './AppDoorChecklist.tsx';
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
  };
  /** The request's own answers (shown as earlier answers, read by the copy panel and the document). */
  requestAnswers: Readonly<Record<QuestionId, AnswerValue>>;
  extras?: DocumentExtras | undefined;
  facts?: Readonly<Record<string, string | number | boolean | undefined>> | undefined;
  phiWarning?: boolean | undefined;
  blockedReasons?: readonly string[] | undefined;
  headingLevel?: 2 | 3 | 4 | undefined;
}

/** What went wrong, in words, for a write on one requirement. */
export function describeDoorError(error: unknown): string {
  const f = toApiFailure(error);
  if (f.code === 'CONFLICT') return 'Someone else changed this just now. Close this, look at what is there now, and try again.';
  return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
}

export function DoorWork(props: DoorWorkProps) {
  const { submissionId, requestName, overview, definition, requestAnswers, blockedReasons, headingLevel } = props;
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
          onSave={async (body) => {
            await actions.updateExternalForm.mutateAsync({
              rid: r.requirementId,
              body: { ...body, expectedVersion: r.version },
            });
          }}
        />
      );
    }
    if (r.kind === 'producedDocument' && def?.kind === 'producedDocument') return <DocumentWork {...props} r={r} template={def.template} />;
    return <p style={{ margin: 0 }}>Your analyst works on this with you.</p>;
  };

  return (
    <>
      <AppDoorChecklist
        requirements={overview.requirements}
        requestName={requestName}
        renderWork={renderWork}
        onWaive={(r, mode) => setDialog({ r, mode })}
        blockedReasons={blockedReasons}
        headingLevel={headingLevel}
      />
      {dialog ? (
        <AppWaiveDialog
          mode={dialog.mode}
          requirementLabel={dialog.r.label}
          requestName={requestName}
          describeError={describeDoorError}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            const body = { reason, expectedVersion: dialog.r.version };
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

function QuestionsWork({ submissionId, overview, definition, requestAnswers, facts, phiWarning, r, viewId }: DoorWorkProps & { r: DoorRequirementView; viewId: string }) {
  const actions = useDoorActions(submissionId);
  const qc = useQueryClient();
  const hasAi = r.actions.aiDraft !== undefined;
  const drafts = useDoorDrafts(submissionId, hasAi);
  const [jobId, setJobId] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const job = useDoorJob(submissionId, jobId);
  const pending = (drafts.data ?? []).filter((s) => s.requirementId === r.requirementId && s.status === 'pending').length;
  let task: AppAiTaskState = { state: 'notStarted' };
  if (failure) task = { state: 'failed', cause: failure };
  else if (jobId !== undefined && (job.data === undefined || job.data.status === 'queued' || job.data.status === 'running')) task = { state: 'working' };
  else if (job.data?.status === 'failed')
    task = {
      state: 'failed',
      cause: job.data.cause ?? 'The AI draft could not be made.',
    };
  else if (job.data?.status === 'succeeded') task = { state: 'done', count: pending };

  return (
    <AppDoorQuestions
      requirement={r}
      definition={definition}
      viewId={viewId}
      answers={{ ...requestAnswers, ...overview.answers }}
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
              onRequest: () => {
                setFailure(null);
                setJobId(undefined);
                actions.requestAiDraft.mutate(r.requirementId, {
                  onSuccess: (res) => setJobId(res.jobId),
                  onError: (error) => setFailure(toApiFailure(error).message),
                });
              },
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
  );
}

function DocumentWork({
  submissionId,
  overview,
  definition,
  requestAnswers,
  extras,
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
