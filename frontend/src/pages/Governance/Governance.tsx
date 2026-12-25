/**
 * Governance (`/submissions/:id/governance`, intake team only): where the decision is recorded and read. This file reads the request, its
 * pinned definition and the IT domains' sign-offs and decides what to show: loading, "not available", a failed read, the coordinator's page
 * (a request still in IT domain review is sent there: "Send to governance" lives only on that page), a short sentence for an earlier stage,
 * or the desk. It also holds the choices made, ABOVE the desk, so Reload (which starts the desk again) never loses one.
 *
 * Whether a request is "still in domain review" is decided only from a read made since this page opened (`useWorkspaceSubmission` never
 * shows a copy cached before), so a stage cached before "Send to governance" cannot send the person back.
 *
 * HCI: Constraints and Learned helplessness (what is missing is said by name), Tolerance (a failure says whether anything was recorded;
 * every choice is kept), Gulf of evaluation (after recording, the decision is read back in words).
 */
import { Spinner } from '@fluentui/react-components';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { AppLink } from '../../components/common/index.ts';
import { viewQuestions, governanceViewId } from '../../components/governance/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { UnsavedGuard } from '../../components/layout/unsaved/index.ts';
import { toIso } from '../../components/fields/AppDateField.tsx';
import { judgeReads, NotAvailable, ReReadNotice, StepWords, StepWordsContext, type Read } from '../../components/reviewer/index.ts';
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import { ReviewFailed } from '../../components/signoff/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useReview } from '../../hooks/queries/useDomains.ts';
import { useListedRequest, useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission } from '../../hooks/queries/useWorkspace.ts';
import { ListedTitle } from '../Workspace/ListedTitle.tsx';
import { GovernanceDesk } from './GovernanceDesk.tsx';
import type { Choices } from './useDecisionDesk.ts';

/** One request at a time: moving to another request starts a fresh page, so the choices made do not carry over. */
export function Governance() {
  const { id = '' } = useParams();
  return <GovernanceFor key={id} id={id} />;
}

/** With the title already drawn from a list, the words alone say it is loading (a spinner is a loop); without one, the spinner. */
function LoadingWords({ id }: { id: string }) {
  const listed = useListedRequest(id);
  return listed ? <div role="status">Loading governance…</div> : <Spinner label="Loading governance…" labelPosition="after" />;
}

/**
 * What the form starts as: only the saved body, and the date as today. The server keeps the old outcome and date when a request is
 * reopened, so none of them is ever the starting choice (D-34): the outcome is chosen again every time.
 */
function startingChoices(definition: Definition, answers: Readonly<Record<string, AnswerValue | undefined>>, today: string): Choices {
  const out: Choices = {};
  for (const q of viewQuestions(definition, governanceViewId(definition))) out[q.id] = undefined;
  if (GOVERNANCE_BODY_QUESTION_ID in out) out[GOVERNANCE_BODY_QUESTION_ID] = answers[GOVERNANCE_BODY_QUESTION_ID];
  if ('gov.date' in out) out['gov.date'] = today;
  return out;
}

function GovernanceFor({ id }: { id: string }) {
  const qc = useQueryClient();
  const submission = useWorkspaceSubmission(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  // Any review gives the whole list of peers. The decision closes the reviews, so an open one is preferred but a
  // signed-off one (and then any) still shows who signed after the decision.
  const reviews = staffData?.submission.domainReviews ?? [];
  const reviewDomain = (reviews.find((r) => r.closedAt === undefined) ?? reviews.find((r) => r.status === 'signedOff') ?? reviews[0])?.domain;
  const review = useReview(id, reviewDomain);
  const doors = useDoorsOverview(id);
  const [reloads, setReloads] = useState(0);
  const [done, setDone] = useState<string | null>(null);
  const [words] = useState(() => new StepWords());
  const [today] = useState(() => toIso(new Date()));
  const [start, setStart] = useState<{
    values: Choices;
    baseline: Choices;
  } | null>(null);
  const back = `/submissions/${id}/workspace`;
  const reads = judgeReads([
    { what: 'this request', query: submission },
    ...(staffData !== undefined ? [{ what: 'the questions', query: definition }] : []),
    ...(reviewDomain !== undefined ? [{ what: 'the sign-offs', query: review }] : []),
  ]);
  const failedPage = (r: Read) => (
    <ReviewFailed
      what={r.what}
      error={r.query.error}
      onRetry={() => void r.query.refetch()}
      backTo={r.what === 'this request' ? '/' : back}
      backLabel={r.what === 'this request' ? 'Back to the work queue' : 'Back to the request'}
    />
  );
  if (reads.state === 'gone') return reads.status === 403 ? <NotAvailable /> : failedPage(reads.read);
  if (reads.state === 'failed') return failedPage(reads.read);
  if (reads.state === 'loading')
    return (
      <>
        <ListedTitle id={id} page="Governance" back={{ to: back, label: 'Request' }} />
        <LoadingWords id={id} />
      </>
    );
  if (!staffData || !definition.data) return <NotAvailable />;
  const sub = staffData.submission;
  // Still in IT domain review: "Send to governance" is on the coordinator's page. `replace`, so Back does not return to a page that bounces.
  if (sub.stage === 'domainReview') return <Navigate to={back} replace />;

  // The choices start when the request arrives in governance, from the first read made since, and start again if it leaves and comes back.
  if (sub.stage !== 'governance' && start !== null) setStart(null);
  else if (sub.stage === 'governance' && start === null)
    setStart({ values: startingChoices(definition.data, sub.answers, today), baseline: startingChoices(definition.data, sub.answers, today) });
  const values = start?.values ?? {};
  const reload = (): void => {
    setReloads((n) => n + 1);
    void qc.invalidateQueries({ queryKey: ['review', id] });
    void submission.refetch();
  };
  const governing = sub.stage === 'governance' || sub.stage === 'decided';
  return (
    <StepWordsContext.Provider value={words}>
      <UnsavedGuard>
        <ReReadNotice failed={reads.failed} />
        {governing ? (
          <GovernanceDesk
            key={`${sub.stage}:${reloads}`}
            id={id}
            data={staffData}
            definition={definition.data}
            peers={review.data?.peers ?? []}
            doors={doors.data?.requirements ?? []}
            doorAnswers={doors.data?.answers ?? {}}
            doorsState={doors.isError ? 'failed' : doors.data === undefined ? 'loading' : 'ready'}
            onRetryDoors={() => void doors.refetch()}
            values={values}
            baseline={start?.baseline ?? {}}
            today={today}
            setValue={(qid, v) => setStart((s) => (s === null ? s : { ...s, values: { ...s.values, [qid]: v } }))}
            done={done}
            onDone={setDone}
            onReload={reload}
          />
        ) : (
          <Earlier id={id} data={staffData} definition={definition.data} done={done} />
        )}
      </UnsavedGuard>
    </StepWordsContext.Provider>
  );
}

/** A request that has not reached governance (or was taken back): one sentence, and the way to the request. */
function Earlier({ id, data, definition, done }: { id: string; data: StaffSubmissionResponse; definition: Definition; done: string | null }) {
  const sub = data.submission;
  const stage = definition.workflow.stages.find((s) => s.id === sub.stage);
  const final = stage?.kind === 'terminal';
  usePageTitle({ request: sub.reference, page: 'Governance' });
  return (
    <>
      <AppPageTitle
        title={sub.title || 'Untitled idea'}
        number={sub.reference}
        line="Governance"
        back={{ to: `/submissions/${id}/workspace`, label: 'Request' }}
        travelId={id}
        focus
        stay={false}
      />
      {done !== null ? <div role="status">{done}</div> : null}
      <p>
        {final ? `This request is in “${stage?.label ?? sub.stage}”.` : 'Governance opens when every IT domain has signed off.'}{' '}
        <AppLink to={`/submissions/${id}/workspace`}>Go to the request</AppLink>
      </p>
    </>
  );
}
