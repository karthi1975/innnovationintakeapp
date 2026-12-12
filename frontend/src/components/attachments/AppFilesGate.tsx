/**
 * AppFilesGate: reads the request's files and shows the loading and failure states in words, so the parts that need the
 * list (the Files area, a document slot) only deal with a list that is there. A failure says what could not be done and
 * offers Try again; a refusal (403) says the files are not for this person (Learned helplessness: no silent failure).
 */
import { Spinner } from '@fluentui/react-components';
import type { ListAttachmentsResponse } from '@intake/shared/api/attachments';
import type { ReactNode } from 'react';
import { useAttachments } from '../../hooks/queries/useAttachments.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';

export interface AppFilesGateProps {
  submissionId: string;
  children: (files: ListAttachmentsResponse) => ReactNode;
}

export function AppFilesGate({ submissionId, children }: AppFilesGateProps) {
  const list = useAttachments(submissionId);
  if (list.isPending) return <Spinner size="tiny" label="Loading the files…" labelPosition="after" />;
  if (list.isError) {
    const refused = toApiFailure(list.error).status === 403;
    return (
      <div role="alert">
        <AppMessageBar intent="error" title={refused ? 'You cannot see the files of this request.' : 'We could not load the files.'}>
          {refused ? null : (
            <AppButton variant="secondary" onClick={() => void list.refetch()}>
              Try again
            </AppButton>
          )}
        </AppMessageBar>
      </div>
    );
  }
  return (
    <>
      <div role="status" aria-live="polite">
        {list.stalled ? (
          <>
            <span>Still checking. Refresh later.</span>{' '}
            <AppButton variant="secondary" onClick={list.refresh}>
              Refresh
            </AppButton>
          </>
        ) : null}
      </div>
      {children(list.data)}
    </>
  );
}
