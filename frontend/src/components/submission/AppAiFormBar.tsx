/**
 * AppAiFormBar: the line above the live form on the one-screen AI page (D-53). Progress in words ("6 of 9
 * answered"), how many suggestions are still to check, and "Accept all N suggestions", which is there only
 * while some are pending ("Accept the suggestion" when there is only one). What "Accept all" did is said
 * afterwards in plain words in a polite live region, and focus goes to that sentence (without scrolling), so the
 * person reads down from the top of the form rather than being sent into an answer box.
 * The button never replaces an answer the person typed; the message says which suggestions were left and why.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useRef } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { plural } from './format.ts';

export interface AppAiFormBarProps {
  answered: number;
  total: number;
  /** Suggestions still to check that belong on the form now (a hidden follow-up's is not counted). */
  pending: number;
  /** Questions still needing the person's own answer; shown ("5 need your answer") only while suggestions wait. */
  needed?: number | undefined;
  busy: boolean;
  onAcceptAll: () => void;
  /** What the last "Accept all" did, in words. */
  result: string | null;
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.inline },
  count: { fontWeight: tokens.fontWeightSemibold },
  muted: { color: brand.slateGray },
  // Focused by script only, never by Tab: the ring is not drawn (a pointer or a screen reader lands here, and the text is the point).
  result: { outlineStyle: 'none' },
});

export function AppAiFormBar({ answered, total, pending, needed, busy, onAcceptAll, result }: AppAiFormBarProps) {
  const styles = useStyles();
  const resultRef = useRef<HTMLDivElement>(null);
  // When "Accept all" has said what it did, that sentence is where focus goes. `preventScroll`: the page stays put.
  useEffect(() => {
    if (result) resultRef.current?.focus({ preventScroll: true });
  }, [result]);
  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <span className={styles.count}>{`${answered} of ${total} answered`}</span>
        {pending > 0 ? <span>{`${plural(pending, 'suggestion')} to check`}</span> : null}
        {pending > 0 && needed !== undefined && needed > 0 ? <span>{`${needed} need your answer`}</span> : null}
        {pending > 0 ? (
          <AppButton variant="secondary" disabledFocusable={busy} onClick={onAcceptAll}>
            {busy ? 'Filling in…' : pending === 1 ? 'Accept the suggestion' : `Accept all ${plural(pending, 'suggestion')}`}
          </AppButton>
        ) : null}
      </div>
      <div ref={resultRef} role="status" aria-live="polite" tabIndex={-1} className={styles.result}>
        {result}
      </div>
    </div>
  );
}
