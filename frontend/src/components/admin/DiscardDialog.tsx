/**
 * DiscardDialog: throwing the draft away asks first and says what is lost: the number of changes, and that the
 * published version is not touched. The button names the count. A failure stays in the dialog.
 */
import { Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';

export interface DiscardDialogProps {
  typeLabel: string;
  changes: number;
  publishedVersion: number | null;
  onDiscard: () => Promise<void>;
  onCancel: () => void;
}

export function DiscardDialog({ typeLabel, changes, publishedVersion, onDiscard, onCancel }: DiscardDialogProps) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const noun = changes === 1 ? 'change' : 'changes';
  return (
    <Dialog open modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Discard the draft of ${typeLabel}?`}</DialogTitle>
          <DialogContent>
            <p>
              You will lose {changes} unpublished {noun}. The draft goes back to {publishedVersion ? `version ${publishedVersion}` : 'an empty definition'}. Published versions and requests are not touched.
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
              disabledFocusable={busy}
              onClick={
                busy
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
              {`Discard ${changes} ${noun}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
