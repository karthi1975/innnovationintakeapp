/**
 * AppStateMark: one small shape for the state of an IT domain. Four states, and an open flag as a mark on top of one of them: five
 * shapes that differ by outline, fill and position, never by colour alone. It stands beside its word, so it is hidden from screen
 * readers unless it is given a `label`. Edges are the theme's (each at least 3:1 on a card).
 */
import { makeStyles } from '@fluentui/react-components';
import { statusTint } from '../../theme/colors.ts';
import { surface, text } from '../../theme/semantic.ts';
import type { StateName } from './stateWords.ts';

export const MARK = { done: statusTint.success.border, edge: text.muted, again: statusTint.warning.border, ground: surface.card } as const;

export interface AppStateMarkProps {
  state: StateName;
  /** An open flag: a small mark at the corner, over the state's own shape. */
  flagged?: boolean | undefined;
  /** Makes the shape a named image. Leave out beside the word that says the same. */
  label?: string | undefined;
}

const useStyles = makeStyles({ shape: { flexShrink: 0, display: 'block' } });

export function AppStateMark({ state, flagged = false, label }: AppStateMarkProps) {
  const styles = useStyles();
  const a11y = label !== undefined ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const);
  return (
    <svg className={styles.shape} width={14} height={14} viewBox="0 0 14 14" focusable="false" {...a11y}>
      {state === 'signedOff' ? (
        <>
          <circle cx={7} cy={7} r={7} fill={MARK.done} />
          <path d="M3.8 7.2l2.2 2.2 4.2-4.6" fill="none" stroke={MARK.ground} strokeWidth={1.6} />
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
      {flagged ? <path d="M10.8 .2l3 3-3 3-3-3z" fill={MARK.again} stroke={MARK.ground} strokeWidth={0.8} /> : null}
    </svg>
  );
}
