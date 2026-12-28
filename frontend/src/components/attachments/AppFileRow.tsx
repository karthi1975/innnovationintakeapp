/**
 * AppFileRow: one file on a request. Its name, size, who added it and when, its scan status in words (from the one
 * word table; the badge colour only repeats it), and what the person may do with it. Each action carries the file's
 * name, so a screen reader hears "Remove report.pdf", not just "Remove" (HCI Slips vs mistakes, Equity).
 * What may be done comes from the server's answer for this file (`downloadable`, `canRemove`); nothing is worked out here.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkCircle16Regular, Clock16Regular, Delete16Regular, DismissCircle16Regular, Warning16Regular } from '@fluentui/react-icons';
import type { AttachmentDto, AttachmentKindView, AttachmentStatus } from '@intake/shared/api/attachments';
import { COORDINATOR_LABEL } from '@intake/shared/policy/roleLabel';
import type { ReactElement, ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { formatOnWhen, formatWhen } from '../submission/format.ts';
import { STATUS_WORDS, formatBytes } from './attachmentWords.ts';

export interface AppFileRowProps {
  file: AttachmentDto;
  onDownload: (file: AttachmentDto) => void;
  onRemove: (file: AttachmentDto) => void;
  /** The kinds of document of this request type; with `file.canRetag` they offer "Change the kind". */
  kinds?: readonly AttachmentKindView[] | undefined;
  /** Open the change of kind for this file. */
  onRetag?: ((file: AttachmentDto) => void) | undefined;
  /** The change of kind is open for this file: its form, drawn under the row's text. */
  retagForm?: ReactNode;
  /** What the person who handles this request is called; the older types say "analyst". */
  intakeRole?: string | undefined;
  /** The link for this file is being fetched. */
  opening?: boolean | undefined;
  /** Why this file could not be opened, in words. */
  problem?: string | undefined;
}

const ICONS: Record<AttachmentStatus, ReactElement> = {
  uploading: <Clock16Regular aria-hidden />,
  scanning: <Clock16Regular aria-hidden />,
  clean: <CheckmarkCircle16Regular aria-hidden />,
  infected: <DismissCircle16Regular aria-hidden />,
  notScanned: <Warning16Regular aria-hidden />,
  removed: <Delete16Regular aria-hidden />,
};

const useStyles = makeStyles({
  row: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: brand.white,
    ...textStyle.body,
  },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  // A long status wraps inside the card (the badge is otherwise one line and spills past a narrow column).
  badge: { whiteSpace: 'normal', maxWidth: '100%', height: 'auto', textAlign: 'left', overflowWrap: 'anywhere', paddingBlock: tokens.spacingVerticalXXS },
  name: { fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray, margin: 0, overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  problem: { margin: 0, color: brand.redDarker, fontWeight: tokens.fontWeightSemibold },
});

export function AppFileRow({ file, onDownload, onRemove, opening, problem, kinds, onRetag, retagForm, intakeRole }: AppFileRowProps) {
  const styles = useStyles();
  const word = STATUS_WORDS[file.status];
  const statusText = file.statusLabel !== '' ? file.statusLabel : word.label;
  if (file.status === 'removed') {
    // A notice: nothing can be opened, changed or removed. Staff read who (a role), when and why; the owner reads the date only.
    const r = file.removal;
    const when = r ? formatOnWhen(r.at) : '';
    return (
      <li className={styles.row}>
        <div className={styles.head}>
          <span className={styles.name}>{file.displayName}</span>
          <AppBadge variant={word.variant} icon={ICONS.removed} className={styles.badge}>
            {statusText}
          </AppBadge>
        </div>
        <p className={styles.small}>{r?.by !== undefined ? `Removed by ${r.by} ${when}.` : when ? `Removed ${when}.` : 'Removed.'}</p>
        {r?.reason !== undefined ? <p className={styles.small}>{`Reason: ${r.reason}`}</p> : null}
      </li>
    );
  }
  const kindLabel = file.documentKindId !== null ? (kinds?.find((k) => k.id === file.documentKindId)?.label ?? file.documentKindId) : undefined;
  const who = file.mine ? `${file.uploadedBy.name || 'You'} (you)` : file.uploadedBy.name || 'Someone';
  return (
    <li className={styles.row}>
      <div className={styles.head}>
        <span className={styles.name}>{file.displayName}</span>
        <AppBadge variant={word.variant} icon={ICONS[file.status]} className={styles.badge}>
          {statusText}
        </AppBadge>
      </div>
      <p className={styles.small}>{`${formatBytes(file.size)} · ${who}, ${formatWhen(file.uploadedAt)}`}</p>
      {kindLabel !== undefined ? <p className={styles.small}>{`Kind of document: ${kindLabel}`}</p> : null}
      {word.hint && !file.downloadable ? <p className={styles.small}>{word.hint}</p> : null}
      {problem ? (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        {file.downloadable ? (
          <AppButton variant="secondary" aria-label={`Download ${file.displayName}`} disabledFocusable={opening === true} onClick={() => onDownload(file)}>
            Download
          </AppButton>
        ) : null}
        {file.canRetag && onRetag && kinds && kinds.length > 0 ? (
          <AppButton variant="ghost" aria-label={`Change the kind of ${file.displayName}`} onClick={() => onRetag(file)}>
            Change kind…
          </AppButton>
        ) : null}
        {file.canRemove ? (
          <AppButton variant="dangerQuiet" aria-label={`Remove ${file.displayName}`} onClick={() => onRemove(file)}>
            Remove…
          </AppButton>
        ) : file.mine && file.status !== 'uploading' ? (
          <span className={styles.small}>{`Only ${intakeRole === COORDINATOR_LABEL ? 'the intake coordinator' : 'an analyst'} can remove this now.`}</span>
        ) : null}
      </div>
      {retagForm}
    </li>
  );
}
