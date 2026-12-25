/**
 * Workspace (`/submissions/:id/workspace`, intake team only): one request, worked by the analyst. This file
 * reads the request, its workspace view and its definition and chooses what to show: loading, "not available
 * to you" (a 403, or a person who is not staff), a read that failed, or the workspace itself.
 */
import { Spinner } from '@fluentui/react-components';
import { useState } from 'react';
import { useParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { judgeReads, NotAvailable, ReReadNotice } from '../../components/reviewer/index.ts';
import { useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission, useWorkspaceView } from '../../hooks/queries/useWorkspace.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { useListedRequest } from '../../hooks/queries/useQueues.ts';
import { ListedTitle } from './ListedTitle.tsx';
import { useBackToList } from '../../hooks/useBackToList.ts';
import { UnsavedGuard } from '../../components/layout/unsaved/index.ts';
import { StepWords } from '../../components/reviewer/index.ts';
import type { OpenStep } from './useCoordinatorDesk.ts';
import { WorkspaceLoaded } from './WorkspaceLoaded.tsx';
import { WorkspaceReadAgain } from './WorkspaceReadAgain.tsx';

/**
 * While the request reads. With its title already drawn from a list, the words alone say so: a spinner is a loop, and the title that
 * arrived is the sign that the page is on its way. Without a title (a link opened from outside) the spinner stays.
 */
function Loading({ id }: { id: string }) {
  const onClick = useBackToList(id, '/');
  const listed = useListedRequest(id);
  return (
    <>
      <ListedTitle id={id} page="Request" back={{ to: '/', label: 'Work queue', onClick }} />
      {listed ? <div role="status">Loading the request…</div> : <Spinner label="Loading the request…" labelPosition="after" />}
    </>
  );
}

function Failed({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  const f = toApiFailure(error);
  const missing = f.status === 404;
  return (
    <div role="alert">
      <AppMessageBar intent="error" title={missing ? 'We could not find that request.' : `We could not load ${what}.`}>
        {missing ? 'It may have been removed, or the link is not right.' : f.network ? 'We could not reach the server. Check your connection.' : f.message}{' '}
        <AppLink to="/">Back to the work queue</AppLink>
        {missing ? null : (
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

/** One request at a time: moving to another request (the browser's history) starts a fresh page, so nothing typed or read for one carries to the other. */
export function Workspace() {
  const { id = '' } = useParams();
  return <WorkspaceFor key={id} id={id} />;
}

function WorkspaceFor({ id }: { id: string }) {
  const submission = useWorkspaceSubmission(id);
  const view = useWorkspaceView(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const staff = staffData !== undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  // Bumped after "Reload": the screen starts again from what the server holds now.
  const [reloads, setReloads] = useState(0);
  const [lastStep, setLastStep] = useState<string | null>(null);
  // The words of every step: they outlive "Reload", which starts the page again, and are gone with the request.
  const [words] = useState(() => new StepWords<OpenStep>());

  const reads = judgeReads([{ what: 'this request', query: submission }, { what: 'this request', query: view }, ...(staff ? [{ what: 'the questions', query: definition }] : [])]);
  if (reads.state === 'gone')
    return reads.status === 403 ? <NotAvailable /> : <Failed what={reads.read.what} error={reads.read.query.error} onRetry={() => void reads.read.query.refetch()} />;
  if (reads.state === 'failed') return <Failed what={reads.read.what} error={reads.read.query.error} onRetry={() => void reads.read.query.refetch()} />;
  if (reads.state === 'loading') return <Loading id={id} />;
  // A request the person submitted themselves is read through the submitter's own pages.
  if (!staffData) return <NotAvailable />;
  if (!definition.data || !view.data) return <Loading id={id} />;

  // One warning for the page: a reason that is typed and not sent is said before a link would lose it (ADR-S7).
  return (
    <UnsavedGuard>
      <ReReadNotice failed={reads.failed} />
      <WorkspaceReadAgain id={id} words={words}>
        <WorkspaceLoaded
          key={`${staffData.submission.stage}:${reloads}`}
          submission={staffData}
          view={view.data}
          definition={definition.data}
          words={words}
          lastStep={lastStep}
          onStep={setLastStep}
          onReload={() => setReloads((n) => n + 1)}
        />
      </WorkspaceReadAgain>
    </UnsavedGuard>
  );
}
