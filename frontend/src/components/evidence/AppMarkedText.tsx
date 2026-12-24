/**
 * AppMarkedText: text with the requester's own words marked (ARCH-evidence-desk ADR-E1, ADR-E4).
 *
 * A native `<mark>`: yellow (`evidence.mark`) with a 2 px underline, because yellow alone is only 1.2:1 against white.
 * Yellow means "the requester wrote this" and nothing else. Switched off it is plain text with no `<mark>` element, so it
 * costs nothing to draw every answer through it. It owns the look, not when to mark: the caller decides `on`.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { QuoteRange } from '@intake/shared/engine/text/index';
import { evidence } from '../../theme/semantic.ts';
import { MOVE_MS } from './paneScroll.ts';

export interface AppMarkedTextProps {
  text: string;
  /** Where the words are in `text`; 'whole' marks all of it; null or off marks nothing. */
  range: QuoteRange | 'whole' | null;
  on: boolean;
}

const useStyles = makeStyles({
  mark: {
    backgroundColor: evidence.mark,
    color: evidence.line,
    textDecorationLine: 'underline',
    textDecorationThickness: tokens.strokeWidthThick,
    textDecorationColor: evidence.line,
    textDecorationSkipInk: 'none',
    textUnderlineOffset: tokens.strokeWidthThickest,
    borderRadius: tokens.borderRadiusSmall,
    boxDecorationBreak: 'clone',
    animationName: { from: { backgroundColor: 'transparent' }, to: { backgroundColor: evidence.mark } },
    animationDuration: `${MOVE_MS}ms`,
    animationTimingFunction: 'ease-out',
    '@media (prefers-reduced-motion: reduce)': { animationDuration: '0ms' },
  },
});

export function AppMarkedText({ text, range, on }: AppMarkedTextProps) {
  const styles = useStyles();
  if (!on || range === null) return <>{text}</>;
  const { start, end } = range === 'whole' ? { start: 0, end: text.length } : range;
  if (start >= end || end > text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, start)}
      <mark className={styles.mark}>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}
