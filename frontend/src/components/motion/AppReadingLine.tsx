/**
 * AppReadingLine (moment 10): while AI is reading, one thin line moves, and it stops by itself after five seconds and rests.
 * The words that say what is happening stay beside it; the line is decoration, so it is hidden from screen readers.
 * It is the only loop in the app, and it is finite: its repeats add up to exactly `duration.readingTotal`.
 * With reduced motion it does not move at all.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useRef } from 'react';
import { border, action } from '../../theme/semantic.ts';
import { curve, duration } from '../../theme/motion.ts';
import { useReducedMotion } from './useReducedMotion.ts';

export interface AppReadingLineProps {
  /** True while AI is reading. */
  active: boolean;
  className?: string | undefined;
}

const useStyles = makeStyles({
  track: {
    display: 'block',
    position: 'relative',
    overflow: 'hidden',
    height: tokens.strokeWidthThick,
    backgroundColor: border.quiet,
    width: '100%',
  },
  mover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '30%',
    backgroundColor: action.quiet,
    opacity: 0,
  },
});

export function AppReadingLine({ active, className }: AppReadingLineProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const mover = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = mover.current;
    if (!active || reduced || !el || typeof el.animate !== 'function') return;
    const run = el.animate(
      [
        { transform: 'translateX(-100%)', opacity: 1 },
        { transform: 'translateX(340%)', opacity: 1 },
      ],
      {
        duration: duration.reading,
        iterations: Math.round(duration.readingTotal / duration.reading),
        easing: curve.move,
      },
    );
    // Nothing is held after the last turn: the line is simply at rest.
    run.onfinish = () => run.cancel();
    return () => run.cancel();
  }, [active, reduced]);
  return (
    <span aria-hidden="true" className={mergeClasses(styles.track, className)} data-reading={active ? 'on' : 'rest'}>
      <span ref={mover} className={styles.mover} />
    </span>
  );
}
