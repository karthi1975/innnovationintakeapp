/**
 * AppRequestLines (moment 11): once, when a request is sent, a curve is drawn from the request to each IT domain that will see it.
 * 1 to 12 domains, 480 ms in all (`lineTiming`). The picture is only decoration: the domains are always a plain list (the same content
 * for a screen reader, and the whole thing on a narrow screen, where no curve is drawn and the list sits under the request). A domain
 * that arrives later opens as a line (moment 5) and gets its curve as the row opens.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { curve, lineTiming } from '../../theme/motion.ts';
import { action, text } from '../../theme/semantic.ts';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import type { StateName } from '../progress/stateWords.ts';
import { AppFold } from './AppFold.tsx';
import { useReducedMotion } from './useReducedMotion.ts';

export interface AppRequestLinesProps {
  /** The request: its title (and number). */
  request: ReactNode;
  domains: readonly { id: string; label: string; state?: StateName | undefined }[];
  /** What a screen reader says for the list, once: "Sent to 3 IT domains". Default "IT domains". */
  listLabel?: string | undefined;
  /** Draw the curves as the page opens. Without it they are simply there. */
  animate?: boolean | undefined;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    alignItems: 'stretch',
    ...textStyle.body,
    color: text.primary,
    [media.narrow]: { flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.inline },
  },
  request: {
    alignSelf: 'center',
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
    maxWidth: '33%',
    textWrap: 'balance',
    marginRight: density.gap.inline,
    [media.narrow]: { alignSelf: 'flex-start', maxWidth: '100%', marginRight: 0 },
  },
  gutter: { position: 'relative', flexShrink: 0, width: `calc(${density.gap.page} * 2)`, marginRight: density.gap.inline, [media.narrow]: { display: 'none' } },
  picture: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' },
  curve: { fill: 'none', stroke: action.quiet, strokeWidth: 1.5 },
  list: { position: 'relative', listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', minWidth: 0 },
  item: { display: 'block' },
  label: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, paddingTop: density.gap.tight, paddingBottom: density.gap.tight },
});

export function AppRequestLines({ request, domains, listLabel = 'IT domains', animate = false }: AppRequestLinesProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // The domains there were when this first appeared: any that comes later opens as a line (moment 5) instead of being drawn with these.
  const [first] = useState(() => new Set(domains.map((d) => d.id)));
  // Where each domain's row is (its middle) and how tall the picture is: measured, and measured again whenever the list changes size.
  const [shape, setShape] = useState<{ width: number; height: number; rows: number[] } | null>(null);

  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const measure = (): void => {
      const rows = Array.from(ul.children, (li) => (li as HTMLElement).offsetTop + (li as HTMLElement).offsetHeight / 2);
      const width = gutter.current?.offsetWidth ?? 0;
      setShape((was) =>
        was && was.width === width && was.height === ul.offsetHeight && was.rows.length === rows.length && was.rows.every((y, i) => y === rows[i])
          ? was
          : { width, height: ul.offsetHeight, rows },
      );
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(ul);
    Array.from(ul.children).forEach((li) => watch.observe(li));
    return () => watch.disconnect();
  }, [domains.length]);

  const measured = shape !== null;
  useEffect(() => {
    const el = root.current;
    const box = gutter.current;
    if (!animate || reduced || !el || !box || !measured) return;
    const paths = Array.from(el.querySelectorAll<SVGPathElement>('[data-curve]')).filter((p) => first.has(p.dataset.curve ?? ''));
    // A narrow screen draws no curve (the gutter is `display: none` there), so there is nothing to animate and nothing left running.
    if (paths.length === 0 || typeof paths[0]!.animate !== 'function' || window.getComputedStyle(box).display === 'none') return;
    const runs = paths.map((path, i) => {
      const t = lineTiming(paths.length, i);
      const run = path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: t.duration,
        delay: t.delay,
        easing: curve.enter,
        fill: 'backwards',
      });
      run.onfinish = () => run.cancel();
      return run;
    });
    return () => runs.forEach((r) => r.cancel());
    // Once: the curves are drawn when this part first appears and is measured, never again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured]);

  const height = shape?.height ?? 0;
  const middle = height / 2;
  return (
    <div ref={root} className={styles.root}>
      <span className={styles.request}>{request}</span>
      <div ref={gutter} data-gutter="" aria-hidden="true" className={styles.gutter}>
        {shape ? (
          <svg className={styles.picture} viewBox={`0 0 ${shape.width} ${height}`} focusable="false">
            {domains.map((d, i) => {
              const y = shape.rows[i] ?? middle;
              return (
                <path
                  key={d.id}
                  data-curve={d.id}
                  className={styles.curve}
                  pathLength={1}
                  strokeDasharray={1}
                  d={`M0 ${middle} C ${shape.width / 2} ${middle}, ${shape.width / 2} ${y}, ${shape.width} ${y}`}
                />
              );
            })}
          </svg>
        ) : null}
      </div>
      <ul ref={list} className={styles.list} aria-label={listLabel}>
        {domains.map((d) => {
          const row = (
            <span className={styles.label}>
              {d.state ? <AppStateMark state={d.state} /> : null}
              {d.label}
            </span>
          );
          return (
            <li key={d.id} className={styles.item}>
              {first.has(d.id) ? (
                row
              ) : (
                <AppFold open appear moment="line">
                  {row}
                </AppFold>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
