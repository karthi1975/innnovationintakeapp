/**
 * RespondToInfo (`/submissions/:id/respond`): answering a request for more information, on one page (S29): the message, the questions asked
 * again with their old answers, the follow-ups and the reply, and one button that names who it goes to ("Send my answers to A. Shah").
 * HCI: Gulf of execution, Value-sensitive design, Learned helplessness.
 */
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { useParams } from 'react-router';
import { AppLink, AppMessageBar } from '../../components/common/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { UnsentWords } from '../../components/submission/UnsentWords.tsx';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from '../Intake/pageState.tsx';

import { INFO_RESPONSE_VIEW_ID } from '@intake/shared/definitions/seed/index';
import { ReplyForm } from './ReplyForm.tsx';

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
  const v = submission.view;
  if (!v.infoRequest || v.stage.id !== 'moreInfo' || !submission.editableViewIds.includes(INFO_RESPONSE_VIEW_ID)) {
    return (
      <>
        <AppMessageBar intent="info" title="Nothing is waiting for you on this request.">
          <AppLink to={`/submissions/${v.id}`}>Open this request</AppLink>
        </AppMessageBar>
        <UnsentWords id={v.id} />
      </>
    );
  }
  return <ReplyForm submission={submission} base={base} />;
}
