/**
 * AppRecordKeptDialog: "Record where it is kept" for a required document that cannot be uploaded here (D-43 fallback).
 * It asks where the document is kept (at most 200 characters; a link is not required) and why it is kept outside the
 * app. Both are logged. The button names the document and the request (HCI Slips vs mistakes); a missing answer is
 * said beside its box; a failure stays in the dialog and nothing typed is lost.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Textarea, makeStyles } from '@fluentui/react-components';
import { useId, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { isAnswerLost, useReadAgain } from '../reviewer/answerLost.ts';
import { LostNotice } from '../reviewer/LostNotice.tsx';

/** The longest place the server takes (`RecordElsewhereRequest.location`). */
export const MAX_LOCATION = 200;

export interface AppRecordKeptDialogProps {
  requirementLabel: string;
  /** The reference (or title) of the request. */
  requestName: string;
  onCancel: () => void;
  /** Records it. A rejection is shown in the dialog. */
  onConfirm: (location: string, reason: string) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
}

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  line: { margin: 0 },
});

export function AppRecordKeptDialog({ requirementLabel, requestName, onCancel, onConfirm, describeError }: AppRecordKeptDialogProps) {
  const styles = useStyles();
  const uid = useId();
  const [location, setLocation] = useState('');
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<{ location?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The answer was lost: it may have been recorded, so it is not sent again before the page has been read again.
  const [ownLost, setLost] = useState(false);
  const again = useReadAgain();
  const lost = again.page ? again.doubt : ownLost;

  const submit = async (): Promise<void> => {
    if (busy || lost) return;
    const found: { location?: string; reason?: string } = {};
    if (location.trim() === '') found.location = 'Say where the document is kept.';
    else if (location.trim().length > MAX_LOCATION) found.location = `Use at most ${MAX_LOCATION} characters.`;
    if (reason.trim() === '') found.reason = 'Say why it is kept outside the app.';
    setProblems(found);
    if (found.location !== undefined || found.reason !== undefined) return;
    setFailure(null);
    setBusy(true);
    try {
      await onConfirm(location.trim(), reason.trim());
    } catch (error) {
      if (isAnswerLost(error)) setLost(true);
      else setFailure(describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.');
      setBusy(false);
    }
  };

  return (
    <AppDialog open modalType="alert">
      <DialogSurface aria-describedby={`${uid}-intro`}>
        <DialogBody>
          <DialogTitle>{`Record where ${requirementLabel} is kept: ${requestName}`}</DialogTitle>
          <DialogContent className={styles.content}>
            <p id={`${uid}-intro`} className={styles.line}>
              Files cannot be added here yet. Say where the document is kept instead. This is kept in the history.
            </p>
            <Field
              label="Where is it kept?"
              hint={`At most ${MAX_LOCATION} characters. A link is not required.`}
              required
              validationState={problems.location ? 'error' : 'none'}
              {...(problems.location ? { validationMessage: problems.location } : {})}
            >
              <Input value={location} onChange={(_, d) => setLocation(d.value)} />
            </Field>
            <Field
              label="Why is it kept outside the app?"
              required
              validationState={problems.reason ? 'error' : 'none'}
              {...(problems.reason ? { validationMessage: problems.reason } : {})}
            >
              <Textarea value={reason} rows={3} resize="vertical" onChange={(_, d) => setReason(d.value)} />
            </Field>
            {lost ? (
              <LostNotice earlier={!ownLost} state={again.state} onReload={() => void again.run().then((ok) => ok && setLost(false))} />
            ) : failure ? (
              <div role="alert">
                <AppMessageBar intent="error" title="It was not recorded.">
                  {failure}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onCancel}>
              Cancel
            </AppButton>
            <AppButton variant="primary" disabledFocusable={busy || lost} onClick={() => void submit()}>
              {`Record where ${requirementLabel} is kept for ${requestName}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
