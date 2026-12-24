/**
 * AppDomainBars: one small picture for a whole request, one part per IT domain that is needed. Full green is signed off, half is working
 * on it, empty is waiting, and an amber edge with a dot is "to look at". It is one image with one sentence ("5 IT domains: 1 signed off,
 * 1 working on it, 3 waiting"), and takes counts only, so a requester, who gets four numbers and no names, can have it too.
 * 1 to 12 domains fit in 320 px.
 */
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import { curve, duration } from '../../theme/motion.ts';
import { useReducedMotion } from '../motion/useReducedMotion.ts';
import { MARK } from './AppStateMark.tsx';
import { countsSentence, STATE_ORDER, type DomainCounts, type StateName } from './stateWords.ts';

export interface AppDomainBarsProps {
  counts: DomainCounts;
}

const PART = { w: 12, h: 8, gap: 3 } as const;
const useStyles = makeStyles({
  bars: { display: 'inline-block', verticalAlign: 'middle', maxWidth: '100%', height: 'auto' },
  fill: { transformBox: 'fill-box', transformOrigin: 'left center' },
});

function Part({ state, x, fresh }: { state: StateName; x: number; fresh: boolean }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const done = useRef<SVGRectElement>(null);
  // Moment 3: the part of a domain that has just signed off fills from the left. Parts that were already signed, or are drawn as the page opens, do not.
  useEffect(() => {
    const el = done.current;
    if (!fresh || reduced || !el || typeof el.animate !== 'function') return;
    const run = el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: duration.fill, easing: curve.enter });
    run.onfinish = () => run.cancel();
    return () => run.cancel();
  }, [fresh, reduced]);
  const inner = { x: x + 0.65, y: 0.65, width: PART.w - 1.3, height: PART.h - 1.3 };
  return (
    <g data-state={state}>
      {state === 'signedOff' ? <rect ref={done} className={styles.fill} x={x} y={0} width={PART.w} height={PART.h} rx={2} fill={MARK.done} /> : null}
      {state !== 'signedOff' ? <rect {...inner} rx={1.6} fill={MARK.ground} stroke={state === 'again' ? MARK.again : MARK.edge} strokeWidth={1.3} /> : null}
      {state === 'working' ? <rect x={inner.x} y={inner.y} width={5.5} height={inner.height} fill={MARK.edge} /> : null}
      {state === 'again' ? <circle cx={x + PART.w / 2} cy={PART.h / 2} r={1.5} fill={MARK.again} /> : null}
    </g>
  );
}

export function AppDomainBars({ counts }: AppDomainBarsProps) {
  const styles = useStyles();
  const sentence = countsSentence(counts);
  const parts = STATE_ORDER.flatMap((s) => Array.from({ length: counts[s] }, () => s));
  // Which parts have just become signed off: same number of domains, and a part that was not signed off now is. Worked out while
  // drawing, from the parts of the last draw, so the first draw (the page opening) marks none.
  const key = parts.join(',');
  const [seen, setSeen] = useState({ key, parts, fresh: new Set<number>() });
  if (seen.key !== key) {
    const fresh = new Set<number>();
    if (seen.parts.length === parts.length) parts.forEach((s, i) => s === 'signedOff' && seen.parts[i] !== 'signedOff' && fresh.add(i));
    setSeen({ key, parts, fresh });
  }
  if (sentence === '') return null;
  const width = parts.length * (PART.w + PART.gap) - PART.gap;
  return (
    <svg className={styles.bars} width={width} height={PART.h} viewBox={`0 0 ${width} ${PART.h}`} role="img" aria-label={sentence}>
      {parts.map((s, i) => (
        <Part key={i} state={s} x={i * (PART.w + PART.gap)} fresh={seen.fresh.has(i)} />
      ))}
    </svg>
  );
}
