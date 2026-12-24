/**
 * AppDoneNote: what was just done, in one quiet line, and the way back where the app has one. It is a polite status region, so a
 * screen reader says it once; it takes focus only when asked (`focus`, after a press that moved the page), and then it is not also
 * a live region, because focus already reads it. Undo shows only when it is given one. Whether undo is allowed is the caller's call.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useRef } from 'react';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppFold } from '../motion/AppFold.tsx';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import { AppInlineButton } from './AppInlineButton.tsx';
import { radius } from './styles.ts';

export interface AppDoneNoteProps {
  text: string;
  undo?: { label: string; onUndo: () => void } | undefined;
  /** Move focus to the note when it appears. */
  focus?: boolean | undefined;
  id?: string | undefined;
}

const useStyles = makeStyles({
  note: {
    display: 'flex',
    alignItems: 'baseline',
    columnGap: density.gap.inline,
    ...textStyle.body,
    backgroundColor: statusTint.success.background,
    color: statusTint.success.foreground,
    paddingTop: density.gap.tight,
    paddingBottom: density.gap.tight,
    paddingLeft: density.pad.cardH,
    paddingRight: density.pad.cardH,
    ...radius(tokens.borderRadiusMedium),
    ':focus-visible': { outlineWidth: tokens.strokeWidthThick, outlineStyle: 'solid', outlineColor: statusTint.success.foreground },
  },
  mark: { position: 'relative', top: tokens.strokeWidthThick, flexShrink: 0 },
  undo: { color: 'inherit' },
});

export function AppDoneNote({ text, undo, focus = false, id }: AppDoneNoteProps) {
  const styles = useStyles();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  // Moment 8: the note opens where the step was (160 ms; nothing at all with reduced motion).
  return (
    <AppFold open appear moment="note">
      <div ref={ref} id={id} className={styles.note} {...(focus ? { tabIndex: -1 } : { role: 'status' })}>
        <span className={styles.mark}>
          <AppStateMark state="signedOff" />
        </span>
        <span>
          {text}
          {undo ? (
            <>
              {' '}
              <AppInlineButton className={styles.undo} onClick={undo.onUndo}>
                {undo.label}
              </AppInlineButton>
            </>
          ) : null}
        </span>
      </div>
    </AppFold>
  );
}
