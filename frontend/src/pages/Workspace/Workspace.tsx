/**
 * Workspace (`/submissions/:id/workspace`, intake team only): one request, worked by the analyst. This file
 * reads the request, its workspace view and its definition and chooses what to show: loading, "not available
 * to you" (a 403, or a person who is not staff), a read that failed, or the workspace itself.
 */
import { Spinner } from '@fluentui/react-components';
import { useState } from 'react';
import { useParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { NotAvailable } from '../../components/reviewer/index.ts';
import { useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission, useWorkspaceView } from '../../hooks/queries/useWorkspace.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { WorkspaceLoaded } from './WorkspaceLoaded.tsx';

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

export function Workspace() {
  const { id = '' } = useParams();
  const submission = useWorkspaceSubmission(id);
  const view = useWorkspaceView(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const staff = staffData !== undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  // Bumped after "Reload": the screen starts again from what the server holds now.
  const [reloads, setReloads] = useState(0);
  const [lastStep, setLastStep] = useState<string | null>(null);

  if (submission.isError && toApiFailure(submission.error).status === 403) return <NotAvailable />;
  if (view.isError && toApiFailure(view.error).status === 403) return <NotAvailable />;
  if (submission.isError) return <Failed what="this request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (view.isError) return <Failed what="this request" error={view.error} onRetry={() => void view.refetch()} />;
  if (definition.isError) return <Failed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} />;
  if (submission.isPending || view.isPending || (staff && definition.isPending)) return <Spinner label="Loading the request…" labelPosition="after" />;
  // A request the person submitted themselves is read through the submitter's own pages.
  if (!staffData) return <NotAvailable />;
  if (!definition.data) return <Spinner label="Loading the request…" labelPosition="after" />;

  return (
    <WorkspaceLoaded
      key={`${staffData.submission.stage}:${reloads}`}
      submission={staffData}
      view={view.data}
      definition={definition.data}
      lastStep={lastStep}
      onStep={setLastStep}
      onReload={() => setReloads((n) => n + 1)}
    />
  );
}
