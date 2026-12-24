/**
 * AppRemoveFileDialog: removing a file asks first and names it, on the title and on the button, so the wrong file is
 * hard to remove (HCI Slips vs mistakes, Tolerance). It says the file cannot be brought back. Someone who must give a
 * reason (an analyst or admin) is asked for one; if the server asks for a reason of someone who was not asked, the
 * box appears with its message. A failure stays in the dialog and nothing is lost.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Textarea, makeStyles } from '@fluentui/react-components';
import { useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { describeAttachmentError } from './attachmentWords.ts';

export interface AppRemoveFileDialogProps {
  fileName: string;
  /** Ask for a reason from the start. */
  reasonRequired: boolean;
  onCancel: () => void;
  /** Removes the file. A rejection is shown in the dialog. */
  onConfirm: (reason: string | undefined) => Promise<void>;
}

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  line: { margin: 0 },
});

export function AppRemoveFileDialog({ fileName, reasonRequired, onCancel, onConfirm }: AppRemoveFileDialogProps) {
  const styles = useStyles();
  const [needReason, setNeedReason] = useState(reasonRequired);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (): Promise<void> => {
    if (busy) return;
    if (needReason && reason.trim() === '') {
      setProblem('Say why you are removing this file.');
      return;
    }
    setProblem(null);
    setFailure(null);
    setBusy(true);
    try {
      await onConfirm(reason.trim() === '' ? undefined : reason.trim());
    } catch (error) {
      if (toApiFailure(error).code === 'REASON_REQUIRED') setNeedReason(true);
      setFailure(describeAttachmentError(error));
      setBusy(false);
    }
  };

  return (
    <AppDialog open modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Remove ${fileName}?`}</DialogTitle>
          <DialogContent className={styles.content}>
            <p className={styles.line}>The file cannot be brought back. You can add it again.</p>
            {needReason ? (
              <Field label="Why are you removing it? It is kept in the history." required validationState={problem ? 'error' : 'none'} {...(problem ? { validationMessage: problem } : {})}>
                <Textarea value={reason} rows={3} resize="vertical" onChange={(_, d) => setReason(d.value)} />
              </Field>
            ) : null}
            {failure ? (
              <div role="alert">
                <AppMessageBar intent="error" title="The file was not removed.">
                  {failure}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onCancel}>
              Keep the file
            </AppButton>
            <AppButton variant="danger" disabledFocusable={busy} onClick={() => void submit()}>
              {`Remove ${fileName}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
