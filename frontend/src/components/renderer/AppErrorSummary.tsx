/**
 * AppErrorSummary: the list of problems at the top of a page (HCI Feedback). It takes focus when it
 * appears, and each entry is a link that moves focus to the field. Messages are plain language and
 * say how to fix the problem; the same message sits beside the field.
 */
import { Link, makeStyles, tokens } from '@fluentui/react-components';
import { useId, type Ref } from 'react';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';
import type { ErrorItem } from './types.ts';

export interface AppErrorSummaryProps {
  errors: readonly ErrorItem[];
  onSelect: (questionId: string) => void;
  ref?: Ref<HTMLDivElement>;
}

const useStyles = makeStyles({
  root: {
    backgroundColor: statusTint.danger.background,
    color: statusTint.danger.foreground,
    ...border(statusTint.danger.border, tokens.strokeWidthThick),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.cardH),
  },
  title: { ...textStyle.heading, margin: 0 },
  list: { marginBottom: 0 },
});

const text = (e: ErrorItem): string => (e.message.includes(e.label) ? e.message : `${e.label}: ${e.message}`);

export function AppErrorSummary({ errors, onSelect, ref }: AppErrorSummaryProps) {
  const styles = useStyles();
  const titleId = useId();
  if (errors.length === 0) return null;
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-labelledby={titleId} className={styles.root}>
      <h2 id={titleId} className={styles.title}>
        There is a problem
      </h2>
      <ul className={styles.list}>
        {errors.map((e) => (
          <li key={e.questionId}>
            <Link
              href={`#${e.questionId}`}
              onClick={(ev) => {
                ev.preventDefault();
                onSelect(e.questionId);
              }}
            >
              {text(e)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
