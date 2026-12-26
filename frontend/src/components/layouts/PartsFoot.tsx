/**
 * PartsFoot: the buttons under a form with named parts and under its check page: the one red button, Back, Finish later. It stays at the bottom
 * of the window where there is room for it (wide and tall), and is simply the end of the page on a smaller window or with a large zoom.
 * Finish later saves first; when that fails it says so here, beside the button, and the person stays.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useState, type ReactNode } from 'react';
import { density, media } from '../../theme/density.ts';
import { border, surface } from '../../theme/semantic.ts';
import { AppButton, AppInlineButton } from '../common/index.ts';
import { pad } from '../common/styles.ts';
import type { FormPage } from './FormPageContext.ts';

const useStyles = makeStyles({
  foot: {
    ...pad(density.pad.cardV, '0'),
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.field,
    rowGap: density.gap.inline,
    backgroundColor: surface.page,
    borderTopWidth: tokens.strokeWidthThin,
    borderTopStyle: 'solid',
    borderTopColor: border.quiet,
    [media.wide]: { flexBasis: '100%' },
    [media.twoPane]: { position: 'sticky', bottom: 0, zIndex: 5 },
  },
  // Inside a preview (the admin editor) the foot is only the end of the preview: it never sticks over the page.
  inline: { position: 'static', borderTopWidth: 0 },
  words: { minWidth: 0, overflowWrap: 'anywhere' },
});

export interface PartsFootProps {
  /** The one red button. */
  children: ReactNode;
  /** One short line beside the buttons: why the red button waits. */
  reason?: ReactNode;
  onBack?: (() => void) | undefined;
  /** The page is saving before a move. */
  busy: boolean;
  /** The last move could not save. */
  stayed: boolean;
  page: FormPage | null;
  /** Finish later without a page around the form (a preview); absent: no such button. */
  onSaveForLater?: (() => void) | undefined;
  /** A preview inside another page: not sticky. */
  inline?: boolean | undefined;
}

export function PartsFoot({ children, reason, onBack, busy, stayed, page, onSaveForLater, inline }: PartsFootProps) {
  const styles = useStyles();
  const [leaving, setLeaving] = useState(false);
  const [kept, setKept] = useState(false);
  const wait = busy || leaving;
  const later = async (): Promise<void> => {
    if (wait) return;
    if (!page) {
      onSaveForLater?.();
      return;
    }
    setLeaving(true);
    const left = await page.finishLater();
    setLeaving(false);
    setKept(!left);
  };
  return (
    <div className={mergeClasses(styles.foot, inline && styles.inline)}>
      {children}
      {onBack ? (
        <AppButton variant="secondary" onClick={onBack}>
          Back
        </AppButton>
      ) : null}
      {onSaveForLater ? (
        <AppButton variant="ghost" disabledFocusable={wait} onClick={() => void later()}>
          {leaving ? 'Saving before you go…' : 'Finish later'}
        </AppButton>
      ) : null}
      {reason}
      {page?.saveFailed && (kept || stayed) && !wait ? (
        <span role="alert" className={styles.words}>
          Not saved yet, so you are still on this page. <AppInlineButton onClick={page.retrySave}>Try again</AppInlineButton>
        </span>
      ) : null}
    </div>
  );
}
