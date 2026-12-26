/** EditorNotices: what the draft has to say above the editor: a refresh that failed, a conflict, a refused edit, and a change made by someone else. */
import { ConflictBar } from './ConflictBar.tsx';
import type { DraftEditor } from './draftEditor.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';

interface EditorNoticesProps {
  refreshFailed: string | null;
  onRefresh: () => void;
  editor: DraftEditor;
  onKeepTheirs: () => Promise<void>;
}

export function EditorNotices({ refreshFailed, onRefresh, editor, onKeepTheirs }: EditorNoticesProps) {
  return (
    <>
      {refreshFailed !== null ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="We could not refresh the draft. What you see and your edits are still here.">
            {refreshFailed}{' '}
            <AppButton variant="secondary" onClick={onRefresh}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {editor.conflict ? (
        <ConflictBar
          conflict={editor.conflict}
          waiting={editor.conflictsWaiting}
          onSeeTheirs={editor.seeTheirs}
          onReapply={editor.reapplyMine}
          onDismiss={onKeepTheirs}
        />
      ) : null}
      {editor.problem ? (
        <div role="alert">
          <AppMessageBar intent="error" title={editor.problem} />
        </div>
      ) : null}
      {editor.notice ? (
        <div role="status">
          <AppMessageBar intent="info" title={editor.notice}>
            <AppButton variant="ghost" onClick={editor.dismissNotice}>
              Dismiss
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
    </>
  );
}
