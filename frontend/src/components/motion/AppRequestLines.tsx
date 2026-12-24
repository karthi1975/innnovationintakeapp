/**
 * AppRequestLines (moment 11): once, when a request is sent, a line is drawn from the request to each IT domain that will see it: a short
 * trunk leaves the request, and a branch runs to each domain. 1 to 12 domains, 480 ms in all (`lineTiming`). The picture is only
 * decoration: the domains are always a plain list (the same content for a screen reader, and the whole thing on a narrow screen, where no
 * line is drawn and the list sits under the request).
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useRef, type ReactNode } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { curve, duration, lineTiming } from '../../theme/motion.ts';
import { action, text } from '../../theme/semantic.ts';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import type { StateName } from '../progress/stateWords.ts';
import { useReducedMotion } from './useReducedMotion.ts';

export interface AppRequestLinesProps {
  /** The request: its number and title. */
  request: ReactNode;
  domains: readonly { id: string; label: string; state?: StateName | undefined }[];
  /** Draw the lines as the page opens. Without it they are simply there. */
  animate?: boolean | undefined;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    alignItems: 'center',
    ...textStyle.body,
    color: text.primary,
    [media.narrow]: { flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.inline },
  },
  request: {
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
    maxWidth: '40%',
    marginRight: density.gap.inline,
    [media.narrow]: { maxWidth: '100%', marginRight: 0 },
  },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', minWidth: 0 },
  row: { display: 'flex', alignItems: 'stretch', columnGap: density.gap.inline },
  stub: {
    display: 'block',
    flexShrink: 0,
    width: density.gap.section,
    height: tokens.strokeWidthThin,
    backgroundColor: action.quiet,
    transformOrigin: 'left center',
    [media.narrow]: { display: 'none' },
  },
  cell: { position: 'relative', flexShrink: 0, width: density.gap.page, [media.narrow]: { display: 'none' } },
  rail: { position: 'absolute', left: 0, width: tokens.strokeWidthThin, top: 0, bottom: 0, backgroundColor: action.quiet },
  railFirst: { top: '50%' },
  railLast: { bottom: '50%' },
  branch: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: tokens.strokeWidthThin,
    backgroundColor: action.quiet,
    transformOrigin: 'left center',
  },
  label: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, paddingTop: density.gap.tight, paddingBottom: density.gap.tight },
});

export function AppRequestLines({ request, domains, animate = false }: AppRequestLinesProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!animate || reduced || !el) return;
    const stub = el.querySelector<HTMLElement>('[data-stub]');
    const rails = Array.from(el.querySelectorAll<HTMLElement>('[data-rail]'));
    const branches = Array.from(el.querySelectorAll<HTMLElement>('[data-branch]'));
    // A narrow screen draws no line (it is `display: none` there), so there is nothing to animate and nothing left running.
    if (!stub || typeof stub.animate !== 'function' || window.getComputedStyle(stub).display === 'none') return;
    const runs: Animation[] = [];
    const go = (target: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions): void => {
      const run = target.animate(keyframes, { fill: 'backwards', ...options });
      run.onfinish = () => run.cancel();
      runs.push(run);
    };
    go(stub, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: duration.linesLead, easing: curve.enter });
    rails.forEach((rail) => go(rail, [{ opacity: 0 }, { opacity: 1 }], { duration: duration.linesLead, easing: curve.enter }));
    branches.forEach((branch, i) => {
      const t = lineTiming(branches.length, i);
      go(branch, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: t.duration, delay: t.delay, easing: curve.enter });
    });
    return () => runs.forEach((r) => r.cancel());
    // Once: the lines are drawn when this part first appears, never again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const last = domains.length - 1;
  return (
    <div ref={root} className={styles.root}>
      <span className={styles.request}>{request}</span>
      <span data-stub="" aria-hidden="true" className={styles.stub} />
      <ul className={styles.list} aria-label="IT domains">
        {domains.map((d, i) => (
          <li key={d.id} className={styles.row}>
            <span aria-hidden="true" className={styles.cell}>
              {domains.length > 1 ? (
                <span data-rail="" className={mergeClasses(styles.rail, i === 0 && styles.railFirst, i === last && styles.railLast)} />
              ) : null}
              <span data-branch="" className={styles.branch} />
            </span>
            <span className={styles.label}>
              {d.state ? <AppStateMark state={d.state} /> : null}
              {d.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
