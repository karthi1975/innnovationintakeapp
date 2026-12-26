/**
 * CheckMissing: what Send still waits for, said calmly at the top of the check page (S28). One question stands here itself; several are links to
 * their steps. A question answered here stays until the person leaves the page, so it does not vanish at the first letter. What a change
 * opened stands under that change (`AppWhereItGoes`) and is not said twice.
 * HCI: Feedback (the count follows each answer, in a live line), Recognition (short names), Tolerance (nothing is called a problem).
 */
import { makeStyles } from '@fluentui/react-components';
import { useState, type Ref } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { surface } from '../../theme/semantic.ts';
import { AppInlineButton } from '../common/index.ts';
import { pad, radius } from '../common/styles.ts';
import type { ErrorItem } from '../renderer/types.ts';
import type { CheckChanges } from '../routing/checkChangesContext.ts';
import { gapsLine } from './gapsLine.ts';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...pad(density.pad.cardV, density.pad.cardH),
    ...radius(density.gap.tight),
    backgroundColor: surface.card,
    scrollMarginTop: density.stickyTop,
  },
  line: { ...textStyle.labelDense, margin: 0 },
  text: { margin: 0 },
  list: { margin: 0, paddingLeft: density.gap.page, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

/** The question that stands on the check page to be answered there: the only one missing, kept once it is answered. */
export function useQuestionHere(changes: CheckChanges | null, missing: readonly ErrorItem[], isVisible: (id: string) => boolean) {
  const [here, setHere] = useState<string | null>(null);
  const waiting = changes ? missing.filter((m) => !changes.left.includes(m.questionId) && !changes.openedHere.includes(m.questionId)) : [];
  const only = waiting.length === 1 && changes?.canChange(waiting[0]!.questionId) ? waiting[0]!.questionId : null;
  // Derived while rendering: a new single gap takes the place; several gaps are links; an answered one keeps its place.
  const next = waiting.length === 0 ? here : only;
  if (next !== here) setHere(next);
  // Opened again under its domain, it stands there: one question is never on the page twice.
  const shown = next !== null && isVisible(next) && changes?.editing?.questionId !== next ? next : null;
  return { here: shown, waiting };
}

export interface CheckMissingProps {
  changes: CheckChanges;
  waiting: readonly ErrorItem[];
  here: string | null;
  nameOf: (id: string) => string;
  /** Goes to the question's step; Continue comes back. */
  onGoTo: (id: string) => void;
  boxRef: Ref<HTMLDivElement>;
}

export function CheckMissing({ changes, waiting, here, nameOf, onGoTo, boxRef }: CheckMissingProps) {
  const styles = useStyles();
  if (waiting.length === 0 && here === null) return null;
  const invalid = waiting.find((m) => m.questionId === here && m.reason !== 'unanswered');
  return (
    <div ref={boxRef} role="group" aria-label="What is missing" tabIndex={-1} className={styles.root}>
      <p role="status" className={styles.line}>
        {waiting.length > 0 ? gapsLine(waiting) : 'Nothing is missing now.'}
      </p>
      {invalid ? <p className={styles.text}>{invalid.message}</p> : null}
      {here !== null ? (
        <div data-in-place="">{changes.renderQuestion(here)}</div>
      ) : (
        <ul className={styles.list}>
          {waiting.map((m) => (
            <li key={m.questionId}>
              <AppInlineButton
                onClick={() => {
                  if (!changes.focusInPlace(m.questionId)) onGoTo(m.questionId);
                }}
              >
                {nameOf(m.questionId)}
              </AppInlineButton>
              {m.reason === 'unanswered' ? null : ` ${m.message}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
