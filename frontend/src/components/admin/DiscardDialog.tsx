/**
 * DiscardDialog: throwing the draft away asks first and says what is lost: the number of changes, and that the
 * published version is not touched. The button names the count. A failure stays in the dialog.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';

export interface DiscardDialogProps {
  typeLabel: string;
  /** What the server's draft differs by now; `null` while it is being counted or when it could not be. */
  changes: number | null;
  /** The count could not be read: say so rather than guess. */
  countFailed?: boolean;
  publishedVersion: number | null;
  onDiscard: () => Promise<void>;
  onCancel: () => void;
}

export function DiscardDialog({ typeLabel, changes, countFailed = false, publishedVersion, onDiscard, onCancel }: DiscardDialogProps) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const noun = changes === 1 ? 'change' : 'changes';
  const counting = changes === null && !countFailed;
  return (
    <AppDialog open modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Discard the draft of ${typeLabel}?`}</DialogTitle>
          <DialogContent>
            <p>
              {counting ? 'Counting the unpublished changes…' : changes === null ? 'You will lose the unpublished changes in this draft.' : `You will lose ${changes} unpublished ${noun}.`} The draft goes back to {publishedVersion ? `version ${publishedVersion}` : 'an empty definition'}. Published versions and requests are not touched.
            </p>
            {failure ? (
              <div role="alert">
                <AppMessageBar intent="error" title="The draft was not discarded.">
                  {failure}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onCancel}>
              Keep editing
            </AppButton>
            <AppButton
              variant="danger"
              disabledFocusable={busy || counting}
              onClick={
                busy || counting
                  ? undefined
                  : () => {
                      setBusy(true);
                      setFailure(null);
                      onDiscard().catch((e: unknown) => {
                        setBusy(false);
                        setFailure(toApiFailure(e).message);
                      });
                    }
              }
            >
              {changes === null ? 'Discard the draft' : `Discard ${changes} ${noun}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
