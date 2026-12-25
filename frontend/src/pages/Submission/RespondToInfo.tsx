/**
 * RespondToInfo (`/submissions/:id/respond`): answering a request for more information. The reply is the
 * `infoResponse` view, one question per page, with the analyst's message kept on every page (Memory and
 * load) and the questions they asked about linked above it. The last button names who it goes to
 * ("Send my answers to A. Shah"). HCI: Gulf of execution, Value-sensitive design, Learned helplessness.
 */
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AppLink, AppMessageBar } from '../../components/common/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppInfoRequestBanner, SubmissionForm, answersOf, resumePoint, withFollowUps } from '../../components/submission/index.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from '../Intake/pageState.tsx';

const INFO_VIEW = 'infoResponse';

type EarlierFollowUp = NonNullable<SubmitterSubmissionResponse['view']['infoRequest']>['answeredEarlier'][number];

/** What was answered, in words, for the read-only "Answered earlier" list. */
function earlierAnswerText(f: EarlierFollowUp): string {
  const a = f.answer;
  if (a === undefined || a === null) return 'No answer was given.';
  if (typeof a === 'object' && 'cannotAnswer' in a) return "You said: I can't answer this.";
  if (typeof a === 'boolean') return a ? 'Yes' : 'No';
  if (typeof a === 'string') return f.options?.find((o) => o.id === a)?.label ?? a;
  return String(a);
}

export function RespondToInfo() {
  const { id = '' } = useParams();
  // One page per request: nothing typed here is carried over when the address moves to another request (W9).
  return <RespondToInfoPage key={id} id={id} />;
}

function RespondToInfoPage({ id }: { id: string }) {
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  usePageTitle('Answer the questions');
  // A failed re-read with the request already on screen is not "could not load": the form keeps what is typed (W1).
  if (submission.data === undefined)
    return submission.isError ? <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} /> : <Loading what="your request" />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  if (definition.data === undefined)
    return definition.isError ? <LoadFailed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} /> : <Loading what="the questions" />;
  return <RespondLoaded submission={submission.data} base={definition.data} />;
}

function RespondLoaded({ submission, base }: { submission: SubmitterSubmissionResponse; base: PinnedDefinition }) {
  const navigate = useNavigate();
  const v = submission.view;
  const info = v.infoRequest;
  const definition = useMemo(() => withFollowUps(base, INFO_VIEW, info?.followUps ?? []), [base, info]);
  const initialPage = useMemo(
    () => resumePoint(definition, INFO_VIEW, answersOf(v.answers)).page,
    // Chosen once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!info || v.stage.id !== 'moreInfo' || !submission.editableViewIds.includes(INFO_VIEW)) {
    return (
      <AppMessageBar intent="info" title="Nothing is waiting for you on this request.">
        <AppLink to={`/submissions/${v.id}`}>Open this request</AppLink>
      </AppMessageBar>
    );
  }
  const asked = info.askedQuestionIds.map((qid) => ({
    id: qid,
    label: base.questions.find((q) => q.id === qid)?.label ?? qid,
    to: `/submissions/${v.id}/edit?question=${encodeURIComponent(qid)}`,
  }));
  const earlier = info.answeredEarlier.map((f) => ({ id: f.id, label: f.label, answer: earlierAnswerText(f) }));
  return (
    <SubmissionForm
      submission={submission}
      definition={definition}
      viewId={INFO_VIEW}
      heading={`Questions from ${info.askedBy}`}
      initialPage={initialPage}
      note={`About “${v.title || 'your request'}”${v.reference ? `, ${v.reference}` : ''}.`}
      intro={<AppInfoRequestBanner askedBy={info.askedBy} at={info.at} message={info.message} asked={asked} followUps={info.followUps.length} answeredEarlier={earlier} />}
      finish={{
        kind: 'transition',
        transitionId: 'respondInfo',
        label: `Send my answers to ${info.askedBy}`,
        onDone: () => void navigate(`/submissions/${v.id}/sent`, { state: { reply: info.askedBy } }),
      }}
    />
  );
}
