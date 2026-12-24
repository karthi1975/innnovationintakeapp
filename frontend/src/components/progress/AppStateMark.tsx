/**
 * AppStateMark: one small shape for the state of an IT domain. Four states, and an open flag as a mark on top of one of them: five
 * shapes that differ by outline, fill and position, never by colour alone. It stands beside its word, so it is hidden from screen
 * readers unless it is given a `label`. Edges are the theme's (each at least 3:1 on a card).
 */
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import { statusTint } from '../../theme/colors.ts';
import { curve, duration } from '../../theme/motion.ts';
import { surface, text } from '../../theme/semantic.ts';
import { useReducedMotion } from '../motion/useReducedMotion.ts';
import type { StateName } from './stateWords.ts';

export const MARK = { done: statusTint.success.border, edge: text.muted, again: statusTint.warning.border, ground: surface.card } as const;

export interface AppStateMarkProps {
  state: StateName;
  /** An open flag: a filled amber diamond at the top right, over the state's own shape (8 of the 14 pixels, so it is plain at a glance). */
  flagged?: boolean | undefined;
  /** Makes the shape a named image. Leave out beside the word that says the same. */
  label?: string | undefined;
}

const useStyles = makeStyles({ shape: { flexShrink: 0, display: 'block' }, grow: { transformBox: 'fill-box', transformOrigin: 'center' } });

export function AppStateMark({ state, flagged = false, label }: AppStateMarkProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const disc = useRef<SVGCircleElement>(null);
  const tick = useRef<SVGPathElement>(null);
  // Moment 3: when a domain signs off while this is on screen, the disc fills and then the tick is drawn. Never when the page opens.
  const [seen, setSeen] = useState({ state, drawn: false });
  if (seen.state !== state) setSeen({ state, drawn: state === 'signedOff' });
  useEffect(() => {
    if (!seen.drawn || reduced) return;
    const runs: Animation[] = [];
    const go = (el: Element | null, keyframes: Keyframe[], options: KeyframeAnimationOptions): void => {
      if (!el || typeof el.animate !== 'function') return;
      const run = el.animate(keyframes, options);
      run.onfinish = () => run.cancel();
      runs.push(run);
    };
    go(
      disc.current,
      [
        { transform: 'scale(0.3)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: duration.fill, easing: curve.enter },
    );
    go(tick.current, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: duration.tick,
      delay: duration.fill,
      easing: curve.move,
      fill: 'backwards',
    });
    return () => runs.forEach((r) => r.cancel());
  }, [seen.drawn, reduced]);
  const a11y = label !== undefined ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const);
  return (
    <svg className={styles.shape} width={14} height={14} viewBox="0 0 14 14" focusable="false" {...a11y}>
      {state === 'signedOff' ? (
        <>
          <circle ref={disc} className={styles.grow} cx={7} cy={7} r={7} fill={MARK.done} />
          <path ref={tick} d="M3.8 7.2l2.2 2.2 4.2-4.6" fill="none" stroke={MARK.ground} strokeWidth={1.6} pathLength={1} strokeDasharray={1} />
        </>
      ) : null}
      {state === 'waiting' ? <circle cx={7} cy={7} r={6} fill={MARK.ground} stroke={MARK.edge} strokeWidth={1.5} /> : null}
      {state === 'working' ? (
        <>
          <circle cx={7} cy={7} r={6} fill={MARK.ground} stroke={MARK.edge} strokeWidth={1.5} />
          <path d="M7 1a6 6 0 0 0 0 12z" fill={MARK.edge} />
        </>
      ) : null}
      {state === 'again' ? <path d="M7 1.2l5.8 5.8L7 12.8 1.2 7z" fill={MARK.ground} stroke={MARK.again} strokeWidth={1.5} /> : null}
      {flagged ? <path d="M10 0l4 4-4 4-4-4z" fill={MARK.again} stroke={MARK.ground} strokeWidth={1} /> : null}
    </svg>
  );
}
