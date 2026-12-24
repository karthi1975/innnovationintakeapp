/**
 * AppDomainBars: one small picture for a whole request, one part per IT domain that is needed. Full green is signed off, half is working
 * on it, empty is waiting, and an amber edge with a dot is "to look at". It is one image with one sentence ("5 IT domains: 1 signed off,
 * 1 working on it, 3 waiting"), and takes counts only, so a requester, who gets four numbers and no names, can have it too.
 * 1 to 12 domains fit in 320 px.
 */
import { makeStyles } from '@fluentui/react-components';
import { MARK } from './AppStateMark.tsx';
import { countsSentence, STATE_ORDER, type DomainCounts, type StateName } from './stateWords.ts';

export interface AppDomainBarsProps {
  counts: DomainCounts;
}

const PART = { w: 12, h: 8, gap: 3 } as const;
const useStyles = makeStyles({ bars: { display: 'inline-block', verticalAlign: 'middle', maxWidth: '100%', height: 'auto' } });

function Part({ state, x }: { state: StateName; x: number }) {
  const inner = { x: x + 0.65, y: 0.65, width: PART.w - 1.3, height: PART.h - 1.3 };
  return (
    <g data-state={state}>
      {state === 'signedOff' ? <rect x={x} y={0} width={PART.w} height={PART.h} rx={2} fill={MARK.done} /> : null}
      {state !== 'signedOff' ? <rect {...inner} rx={1.6} fill={MARK.ground} stroke={state === 'again' ? MARK.again : MARK.edge} strokeWidth={1.3} /> : null}
      {state === 'working' ? <rect x={inner.x} y={inner.y} width={5.5} height={inner.height} fill={MARK.edge} /> : null}
      {state === 'again' ? <circle cx={x + PART.w / 2} cy={PART.h / 2} r={1.5} fill={MARK.again} /> : null}
    </g>
  );
}

export function AppDomainBars({ counts }: AppDomainBarsProps) {
  const styles = useStyles();
  const sentence = countsSentence(counts);
  if (sentence === '') return null;
  const parts = STATE_ORDER.flatMap((s) => Array.from({ length: counts[s] }, () => s));
  const width = parts.length * (PART.w + PART.gap) - PART.gap;
  return (
    <svg className={styles.bars} width={width} height={PART.h} viewBox={`0 0 ${width} ${PART.h}`} role="img" aria-label={sentence}>
      {parts.map((s, i) => (
        <Part key={i} state={s} x={i * (PART.w + PART.gap)} />
      ))}
    </svg>
  );
}
