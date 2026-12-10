/**
 * AppSaveStatus: save state in words (HCI Perceptibility, WCAG 4.1.3).
 *  Saving…  |  Saved 10:42  |  Not saved. Trying again… (2 of 5)  |  Not saved. [Try again]
 * "Saving" and "Saved" are announced politely; a failure is announced at once. An icon backs
 * the words up but is never the only signal.
 */
import { Link, Spinner, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { CheckmarkCircle16Filled, ErrorCircle16Filled } from '@fluentui/react-icons';
import { brand, statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

export type SaveStatus =
  | { kind: 'saving' }
  | { kind: 'saved'; at: string }
  | { kind: 'retrying'; attempt: number; of: number }
  | { kind: 'failed' };

export interface AppSaveStatusProps {
  status: SaveStatus;
  /** Shown as a "Try again" button once automatic retries have stopped. */
  onRetry?: () => void;
}

const useStyles = makeStyles({
  root: { display: 'inline-flex', alignItems: 'center', columnGap: density.gap.tight, ...textStyle.body, color: brand.bodyText },
  ok: { color: statusTint.success.foreground },
  problem: { color: statusTint.danger.foreground, fontWeight: tokens.fontWeightSemibold },
});

export function AppSaveStatus({ status, onRetry }: AppSaveStatusProps) {
  const styles = useStyles();
  if (status.kind === 'retrying' || status.kind === 'failed') {
    return (
      <span role="alert" className={mergeClasses(styles.root, styles.problem)}>
        <ErrorCircle16Filled aria-hidden />
        <span>
          {status.kind === 'retrying' ? `Not saved. Trying again… (${status.attempt} of ${status.of})` : 'Not saved.'}
        </span>
        {status.kind === 'failed' && onRetry ? (
          <Link as="button" onClick={onRetry}>
            Try again
          </Link>
        ) : null}
      </span>
    );
  }
  return (
    <span role="status" aria-live="polite" className={styles.root}>
      {status.kind === 'saving' ? (
        <>
          <Spinner size="extra-tiny" aria-hidden />
          <span>Saving…</span>
        </>
      ) : (
        <>
          <CheckmarkCircle16Filled aria-hidden className={styles.ok} />
          <span>Saved {status.at}</span>
        </>
      )}
    </span>
  );
}
