/** `/admin/types/:typeId` (administrators only): reads the request type and its draft, then shows the editor, or offers to start a draft. */
import { Spinner, makeStyles } from '@fluentui/react-components';
import { NoDraft } from './NoDraft.tsx';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { useAdminDraft, useAdminTypes } from '../../hooks/queries/useAdmin.ts';
import { Link, useParams } from 'react-router';
import { UnsavedGuard } from '../../components/layout/unsaved/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density } from '../../theme/density.ts';
import { EditorWorkspace } from './EditorWorkspace.tsx';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

export function DefinitionEditor() {
  const { typeId = '' } = useParams();
  const types = useAdminTypes();
  const draft = useAdminDraft(typeId);
  const type = types.data?.items.find((t) => t.id === typeId);
  usePageTitle(type ? `Edit ${type.label}` : 'Edit request type');
  const styles = useStyles();

  if (draft.isPending || types.isPending) return <Spinner size="tiny" label="Loading the draft…" labelPosition="after" />;
  const failure = draft.isError || types.isError ? toApiFailure(draft.error ?? types.error) : null;
  const gone = failure !== null && (failure.status === 403 || failure.status === 404);
  // A first load that failed shows the full error. A later read that failed keeps the editor and the person's edits.
  if (failure !== null && (gone || draft.data === undefined || types.data === undefined)) {
    return (
      <div role="alert">
        <AppMessageBar intent="error" title={failure.status === 404 ? 'That request type does not exist.' : 'We could not load the draft.'}>
          {failure.message}{' '}
          <AppButton variant="secondary" onClick={() => void Promise.all([draft.refetch(), types.refetch()])}>
            Try again
          </AppButton>
        </AppMessageBar>
      </div>
    );
  }
  if (!type) {
    return (
      <div className={styles.page}>
        <AppMessageBar intent="error" title="That request type does not exist.">
          <Link to="/admin">Back to request types</Link>
        </AppMessageBar>
      </div>
    );
  }
  if (draft.data === undefined) return null;
  if (draft.data.draft === null) return <NoDraft type={type} typeId={typeId} />;
  return (
    <UnsavedGuard key={typeId}>
      <EditorWorkspace
        typeId={typeId}
        type={type}
        initial={draft.data.draft}
        refreshFailed={failure?.message ?? null}
        onRefresh={() => void Promise.all([draft.refetch(), types.refetch()])}
      />
    </UnsavedGuard>
  );
}
