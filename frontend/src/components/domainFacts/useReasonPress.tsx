/**
 * What a press on a reason does. Two columns: the page marks the words in the request (`onReason`). One column, where the request is not
 * beside the work: the words open right under the thing that was pressed (`wordsUnder` gives them), and the page is not called.
 * Pressing the same reason again closes it. `key` says which line the words belong under.
 */
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppFold } from '../motion/index.ts';
import type { DomainReasonRef } from './AppDomainFacts.tsx';

export interface ReasonPress {
  onReason?: ((ref: DomainReasonRef) => void) | undefined;
  /** One column: the request's words for a reason. Without it the page is called instead. */
  wordsUnder?: ((ref: DomainReasonRef) => string | undefined) | undefined;
}

export function useReasonPress({ onReason, wordsUnder }: ReasonPress) {
  const [shown, setShown] = useState<{ key: string; words: string } | null>(null);
  const handler = (key: string): ((ref: DomainReasonRef) => void) | undefined => {
    if (wordsUnder !== undefined) {
      return (ref) => {
        const words = wordsUnder(ref);
        setShown((s) => (words === undefined || (s?.key === key && s.words === words) ? null : { key, words }));
      };
    }
    return onReason;
  };
  return { handler, shown };
}

const useStyles = makeStyles({ words: { ...textStyle.body, margin: 0, color: text.primary, paddingTop: density.gap.tight, overflowWrap: 'anywhere' } });

/** The words under a line, in one polite status region that opens in place. */
export function ReasonWords({ words }: { words: string | undefined }) {
  const styles = useStyles();
  return <AppFold open={words !== undefined}>{words === undefined ? null : <p role="status" className={styles.words}>{`\u201C${words}\u201D`}</p>}</AppFold>;
}

/**
 * Opening buttons leave while their step is open (the step takes their place), so the one that was pressed is gone when the step closes.
 * `mark(key)` notes which one was pressed (put `data-opener={key}` on it); when the step closes the cursor goes back to it, unless the page
 * has already put the cursor somewhere else on the page (a done note).
 */
export function useOpenerFocus(open: boolean): { mark: (key: string) => void } {
  const key = useRef<string | null>(null);
  useEffect(() => {
    const k = key.current;
    if (open || k === null) return;
    key.current = null;
    const target = document.querySelector<HTMLElement>(`[data-opener="${k}"]`);
    if (target === null) return;
    // The cursor is on the page's body, or still on a control of the step that just closed (Cancel): it goes back. Anywhere else it is the person's own place.
    const at = document.activeElement;
    const block = target.closest('li, section');
    if (at !== null && at !== document.body && !(block?.contains(at) ?? false)) return;
    target.focus();
  }, [open]);
  return { mark: (k) => void (key.current = k) };
}
