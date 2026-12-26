/** The loading, error and "not yours" states every submitter page shares. Text always; no bare spinner. */
import { Spinner } from '@fluentui/react-components';
import type { SubmissionResponse, SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { useParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { UnsentWords } from '../../components/submission/UnsentWords.tsx';
import { toApiFailure } from '../../services/submissionService.ts';

export function Loading({ what }: { what: string }) {
  return <Spinner label={`Loading ${what}…`} labelPosition="after" />;
}

/** A failed read in words, with Try again and a way home (Learned helplessness: no dead end). */
export function LoadFailed({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  const f = toApiFailure(error);
  const forbidden = f.status === 403;
  const missing = f.status === 404;
  return (
    <div role="alert">
      <AppMessageBar intent="error" title={forbidden ? 'You do not have access to this request.' : missing ? 'We could not find that request.' : `We could not load ${what}.`}>
        {forbidden
          ? 'You can only open requests you sent in.'
          : missing
            ? 'It may have been removed, or the link is not right.'
            : f.network
              ? 'We could not reach the server. Check your connection.'
              : f.message}{' '}
        <AppLink to="/">Back to the start page</AppLink>
        {forbidden || missing ? null : (
          <>
            {' '}
            <AppButton variant="secondary" onClick={onRetry}>
              Try again
            </AppButton>
          </>
        )}
      </AppMessageBar>
    </div>
  );
}

/** Staff open a request in the staff workspace (a later task); this page is the submitter's. */
export function isSubmitterView(res: SubmissionResponse): res is SubmitterSubmissionResponse {
  return res.audience === 'submitter';
}

export function NotSubmitterView() {
  const { id } = useParams();
  return (
    <AppMessageBar intent="info" title="This is the submitter's page.">
      You opened a request as a member of staff.{' '}
      {id ? (
        <>
          <AppLink to={`/submissions/${id}/workspace`}>Open it in the workspace</AppLink>{' '}
        </>
      ) : null}
      <AppLink to="/">Back to the start page</AppLink>
    </AppMessageBar>
  );
}

/** The page that describes the idea has nothing to show: its form has no idea box, or the request is closed. Words typed before it closed and not saved are here to copy. */
export function CannotDescribe({ id, editable }: { id: string; editable: boolean }) {
  return (
    <>
      <AppMessageBar intent="info" title={editable ? 'Describing your idea is not part of this form.' : 'This request can no longer be edited here.'}>
        <AppLink to={editable ? `/submissions/${id}/edit` : `/submissions/${id}`}>{editable ? 'Answer the questions' : 'Open this request'}</AppLink>
      </AppMessageBar>
      <UnsentWords id={id} />
    </>
  );
}
