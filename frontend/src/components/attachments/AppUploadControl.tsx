/**
 * AppUploadControl: choose a file and add it. The same control serves the Files area and a document slot.
 *
 * - A real button opens the file chooser (keyboard and screen reader operable); there is no drop area to rely on.
 * - What is allowed is said before choosing. A file that is too large, of a wrong type, over the file count or over the
 *   total is refused at once, naming the file and saying what is allowed; nothing is sent (Feedback).
 * - Progress is text and a bar, and results are announced in a polite live region; a refusal is an alert (Perceptibility).
 * - The patient-information warning sits with the button (O-5). Who may add, and when, is the server's call: its
 *   refusal is shown in its own words and the person is told nothing was added (Learned helplessness).
 */
import { ProgressBar, makeStyles, tokens } from '@fluentui/react-components';
import { Warning16Regular } from '@fluentui/react-icons';
import { formatBytes, type AttachmentDto, type AttachmentLimitsView } from '@intake/shared/api/attachments';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { acceptAttribute, checkBeforeUpload, type KindRule } from '../../services/attachmentRules.ts';
import { UploadCancelled, UploadTransferFailed } from '../../services/attachmentService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { PHI_UPLOAD_WARNING, STATUS_WORDS, countedFiles, describeUploadError } from './attachmentWords.ts';

export interface AppUploadControlProps {
  /** Button text, for example "Choose a file". */
  label: string;
  /** The button's name for assistive technology when a page holds several ("Choose a file for HECVAT"). It starts with `label`. */
  accessibleName?: string | undefined;
  /** What the file may be, in words ("Excel (.xlsx)"), and as extensions for the chooser. */
  acceptedInWords: string;
  extensions: readonly string[];
  limits: AttachmentLimitsView;
  /** Every file on the request, for the count and the total. */
  existing: readonly AttachmentDto[];
  /** The kind of document this upload is for; its accepted types are checked before sending. */
  kind?: KindRule | undefined;
  /** Show the patient-information warning (the capability says whether this site needs it). */
  phiWarning: boolean;
  /** Sends the file and resolves with the file as the server now has it. `onProgress` gets bytes sent and the total. */
  onUpload: (file: File, onProgress: (sent: number, total: number) => void, signal: AbortSignal) => Promise<AttachmentDto>;
  /** A line under the button, for example "The submitter will see this file." */
  note?: string | undefined;
  /** Say the request's totals as well as the size limit of one file. */
  showTotals?: boolean | undefined;
}

type Run =
  | { kind: 'idle' }
  | { kind: 'sending'; name: string; percent: number }
  | { kind: 'added'; id: string; name: string; status: AttachmentDto['status'] }
  | { kind: 'cancelled'; name: string }
  | { kind: 'refused'; message: string; retry?: File };

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
  small: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  warning: { ...textStyle.small, display: 'flex', alignItems: 'center', columnGap: density.gap.tight, margin: 0, color: brand.bodyText, fontWeight: tokens.fontWeightSemibold },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  progress: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  refusal: { margin: 0, color: brand.redDarker, fontWeight: tokens.fontWeightSemibold },
  live: { margin: 0 },
});

/** The percent of a send, as a whole number from 0 to 100. */
const percentOf = (sent: number, total: number): number => (total > 0 ? Math.max(0, Math.min(100, Math.round((sent / total) * 100))) : 0);

export function AppUploadControl({ label, accessibleName, acceptedInWords, extensions, limits, existing, kind, phiWarning, onUpload, note, showTotals }: AppUploadControlProps) {
  const styles = useStyles();
  const uid = useId();
  const input = useRef<HTMLInputElement>(null);
  const [run, setRun] = useState<Run>({ kind: 'idle' });
  // When a file goes, what this control last said may be about it, or no longer true (the count, the total): it is taken back. A file on its way,
  // and one that can still be tried again, stay.
  const files = countedFiles(existing);
  const [filesBefore, setFilesBefore] = useState(files);
  if (files !== filesBefore) {
    setFilesBefore(files);
    if (files < filesBefore && run.kind !== 'sending' && !(run.kind === 'refused' && run.retry)) setRun({ kind: 'idle' });
  }
  const sending = run.kind === 'sending';
  const retryFile = run.kind === 'refused' ? run.retry : undefined;
  // Pressing Cancel while a file is on its way stops the send; nothing is added.
  const controller = useRef<AbortController | null>(null);

  const send = async (file: File): Promise<void> => {
    setRun({ kind: 'sending', name: file.name, percent: 0 });
    const mine = new AbortController();
    controller.current = mine;
    try {
      const added = await onUpload(file, (sent, total) => !mine.signal.aborted && setRun({ kind: 'sending', name: file.name, percent: percentOf(sent, total) }), mine.signal);
      setRun({ kind: 'added', id: added.id, name: file.name, status: added.status });
    } catch (error) {
      if (error instanceof UploadCancelled || mine.signal.aborted) {
        setRun({ kind: 'cancelled', name: file.name });
        return;
      }
      const failure = toApiFailure(error);
      const canRetry = error instanceof UploadTransferFailed || failure.retryable || failure.network;
      setRun({ kind: 'refused', message: describeUploadError(error, file.name), ...(canRetry ? { retry: file } : {}) });
    }
  };

  const chosen = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const refusal = checkBeforeUpload(file, limits, existing, kind);
    if (refusal) setRun({ kind: 'refused', message: refusal });
    else void send(file);
  };

  // The file as the list has it now: its check may have finished since it was added.
  const addedStatus = run.kind === 'added' ? (existing.find((a) => a.id === run.id)?.status ?? run.status) : undefined;
  const counted = existing.filter((a) => a.status !== 'infected' && a.status !== 'removed');
  const totalBytes = counted.reduce((n, a) => n + a.size, 0);
  // Progress is said in steps of ten, so a screen reader is not read every number.
  const spoken = run.kind === 'sending' ? Math.floor(run.percent / 10) * 10 : 0;

  return (
    <div className={styles.root}>
      <div className={styles.actions}>
        <AppButton
          variant="secondary"
          aria-label={accessibleName}
          aria-describedby={`${uid}-types${phiWarning ? ` ${uid}-phi` : ''}`}
          disabledFocusable={sending}
          onClick={() => input.current?.click()}
        >
          {label}
        </AppButton>
        <input ref={input} type="file" hidden accept={acceptAttribute(extensions)} onChange={chosen} />
        {sending ? (
          <AppButton variant="ghost" aria-label={`Cancel uploading ${run.name}`} onClick={() => controller.current?.abort()}>
            Cancel
          </AppButton>
        ) : null}
        {retryFile ? (
          <AppButton variant="ghost" aria-label={`Try again: ${retryFile.name}`} onClick={() => void send(retryFile)}>
            Try again
          </AppButton>
        ) : null}
      </div>
      <p id={`${uid}-types`} className={styles.small}>
        {`Accepted: ${acceptedInWords}. Up to ${formatBytes(limits.maxFileBytes)} each.`}
        {showTotals ? ` A request can have up to ${limits.maxFiles} files and ${formatBytes(limits.maxTotalBytes)} in all. So far: ${counted.length} ${counted.length === 1 ? 'file' : 'files'}, ${formatBytes(totalBytes)}.` : ''}
      </p>
      {phiWarning ? (
        <p id={`${uid}-phi`} className={styles.warning}>
          <Warning16Regular aria-hidden />
          <span>{PHI_UPLOAD_WARNING}</span>
        </p>
      ) : null}
      {note ? <p className={styles.small}>{note}</p> : null}

      {sending ? (
        <div className={styles.progress}>
          <ProgressBar value={run.percent} max={100} thickness="medium" aria-label={`Uploading ${run.name}`} />
        </div>
      ) : null}
      <div role="status" aria-live="polite" className={styles.live}>
        {run.kind === 'sending' ? `Uploading ${run.name}… ${spoken}%. Keep this page open until the file is added.` : null}
        {run.kind === 'cancelled' ? `The upload of ${run.name} was cancelled. Nothing was added.` : null}
        {run.kind === 'added' && addedStatus ? `${run.name} was added. ${STATUS_WORDS[addedStatus].label}.` : null}
      </div>
      <div role="alert">{run.kind === 'refused' ? <p className={styles.refusal}>{run.message}</p> : null}</div>
    </div>
  );
}
