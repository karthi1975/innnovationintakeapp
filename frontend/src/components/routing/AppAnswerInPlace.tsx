/**
 * An answer that can be changed where it stands (S27). `AppAnswerButton` is the answer itself: "No", with a small arrow. Pressing it opens
 * the question under the line (`AppAnswerEditor`): the question, what the change does, and any question it opens. It stays open until
 * Done, so the arrow keys can move through the choices and nothing jumps away under the pointer or the cursor.
 */
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import { ChevronDown16Regular, ChevronUp16Regular } from '@fluentui/react-icons';
import { useContext } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { surface, text as ink } from '../../theme/semantic.ts';
import { useFieldsReadOnly } from '../fields/readOnly.tsx';
import { AppButton, AppInlineButton } from '../common/index.ts';
import { pad, radius } from '../common/styles.ts';
import { CheckChangesContext } from './checkChangesContext.ts';

const useStyles = makeStyles({
  answer: { display: 'inline-flex', alignItems: 'center', columnGap: density.gap.tight, minHeight: density.size.target, overflowWrap: 'anywhere' },
  arrow: { flexShrink: 0 },
  editor: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    rowGap: density.gap.field,
    marginTop: density.gap.tight,
    marginBottom: density.gap.inline,
    ...pad(density.pad.cardV, density.pad.cardH),
    ...radius(density.gap.tight),
    backgroundColor: surface.page,
  },
  question: { width: '100%' },
  note: { ...textStyle.body, margin: 0 },
  held: { color: ink.muted, cursor: 'not-allowed', ':hover': { color: ink.muted } },
});

export interface AppAnswerButtonProps {
  /** Names the place, so focus can come back to it. */
  changeKey: string;
  questionId: string;
  label: string;
  answer: string;
}

export function AppAnswerButton({ changeKey, questionId, label, answer }: AppAnswerButtonProps) {
  const styles = useStyles();
  const changes = useContext(CheckChangesContext);
  if (!changes?.canChange(questionId)) return <span>{answer}</span>;
  const open = changes.editing?.key === changeKey;
  const Arrow = open ? ChevronUp16Regular : ChevronDown16Regular;
  return (
    <AppInlineButton
      className={styles.answer}
      data-change-key={changeKey}
      aria-expanded={open}
      aria-label={`${label}: ${answer}. Change it`}
      onClick={() => changes.toggle(changeKey, questionId)}
    >
      <span>{answer}</span>
      <Arrow aria-hidden className={styles.arrow} />
    </AppInlineButton>
  );
}

/** "Now also Legal. Undo". For the eye; the check page's one live region says the same words once. */
export function AppChangeNote() {
  const styles = useStyles();
  const readOnly = useFieldsReadOnly();
  const changes = useContext(CheckChangesContext);
  if (!changes?.last) return null;
  const { last } = changes;
  return (
    <p className={styles.note}>
      {last.words}
      {last.undone ? null : (
        <>
          {last.words === '' ? '' : ' '}
          <AppInlineButton aria-disabled={readOnly || undefined} className={mergeClasses(readOnly && styles.held)} onClick={readOnly ? undefined : changes.undo}>
            Undo
          </AppInlineButton>
        </>
      )}
    </p>
  );
}

/** The open question. Shown by the line whose key is open. */
export function AppAnswerEditor({ label }: { label: string }) {
  const styles = useStyles();
  const changes = useContext(CheckChangesContext);
  if (!changes?.editing) return null;
  const { editing, last, openedHere } = changes;
  // A change made elsewhere (at the top) is told there.
  const mine = last?.questionId === editing.questionId;
  return (
    <div className={styles.editor} role="group" aria-label={`Change your answer: ${label}`} data-in-place="">
      <div className={styles.question}>{changes.renderQuestion(editing.questionId)}</div>
      {mine ? <AppChangeNote /> : null}
      {openedHere.map((id) => (
        <div key={id} className={styles.question}>
          {changes.renderQuestion(id)}
        </div>
      ))}
      <AppButton variant="secondary" onClick={changes.done}>
        Done
      </AppButton>
    </div>
  );
}
