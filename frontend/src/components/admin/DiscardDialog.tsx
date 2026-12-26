/**
 * DiscardDialog: throwing the draft away asks first and says what is lost: the number of changes, the
 * edits that were not saved, and that the published version is not touched. The button names the count when there is one. A failure stays in the dialog.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';
import { isAnswerLost, LOST_TEXT } from '../reviewer/answerLost.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { countOf } from './adminWords.ts';

export interface DiscardDialogProps {
  typeLabel: string;
  /** What the server's draft differs by now; `null` while it is being counted or when it could not be. */
  changes: number | null;
  /** How many items have edits that are not saved (words that fail a check, an edit that failed or waits on a conflict). */
  notSaved: number;
  /** A new question is written and not added. */
  newQuestion: boolean;
  /** The count could not be read: say so rather than guess. */
  countFailed?: boolean;
  /** The discard is on its way to the server: the box stays until there is an answer. */
  sent?: boolean;
  publishedVersion: number | null;
  onDiscard: () => Promise<void>;
  onCancel: () => void;
}

/** What goes with the draft, in one sentence. `changes` is null when the server could not count them. */
export function lossWords(changes: number | null, notSaved: number, newQuestion: boolean): string {
  const parts = [
    changes === null ? 'the unpublished changes in this draft' : changes > 0 ? countOf(changes, 'unpublished change') : '',
    notSaved > 0 ? `edits not saved in ${countOf(notSaved, 'item')}` : '',
    newQuestion ? 'a new question that is not added' : '',
  ].filter(Boolean);
  if (parts.length === 0) return 'There is nothing to lose: the draft has no changes.';
  return `You will lose ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`}.`;
}

export function DiscardDialog({ typeLabel, changes, notSaved, newQuestion, countFailed = false, sent = false, publishedVersion, onDiscard, onCancel }: DiscardDialogProps) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; text: string } | null>(null);
  const counting = changes === null && !countFailed;
  return (
    <AppDialog open modalType="alert" onOpenChange={(_, d) => !d.open && !sent && onCancel()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Discard the draft of ${typeLabel}?`}</DialogTitle>
          <DialogContent>
            <p>
              {counting ? 'Counting the unpublished changes…' : lossWords(changes, notSaved, newQuestion)} The draft goes back to{' '}
              {publishedVersion ? `version ${publishedVersion}` : 'an empty definition'}. Published versions and requests are not touched.
            </p>
            {failure ? (
              <div role="alert">
                <AppMessageBar intent="error" title={failure.title}>
                  {failure.text}
                </AppMessageBar>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" disabledFocusable={sent} onClick={sent ? undefined : onCancel}>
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
                        setFailure(
                          isAnswerLost(e)
                            ? { title: 'We could not tell whether the draft was discarded.', text: LOST_TEXT }
                            : { title: 'The draft was not discarded.', text: toApiFailure(e).message },
                        );
                      });
                    }
              }
            >
              {sent ? 'Discarding…' : changes === null || changes === 0 ? 'Discard the draft' : `Discard ${countOf(changes, 'change')}`}
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
