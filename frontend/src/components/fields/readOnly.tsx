/**
 * What may not be changed for now: from the press of Send until it is known what happened (S43), the page turns this on. The answers stay
 * readable, selectable and in their place, with the focus, and are read-only: not greyed out as `disabled`. The buttons that would change
 * something are unavailable but keep the focus (`aria-disabled`). Off everywhere else.
 */
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import { createContext, useContext, type ReactNode, type SyntheticEvent } from 'react';
import { surface, text } from '../../theme/semantic.ts';

export const FieldsReadOnlyContext = createContext(false);

export const useFieldsReadOnly = (): boolean => useContext(FieldsReadOnlyContext);

const useStyles = makeStyles({
  held: {
    '& button:not([aria-expanded])': { color: text.muted, backgroundColor: surface.page, cursor: 'not-allowed' },
  },
});

/** What opens and closes only shows something, so it goes on working. */
const changesSomething = (e: SyntheticEvent): boolean => {
  const button = e.target instanceof Element ? e.target.closest('button, input, summary, a') : null;
  return button !== null && !button.hasAttribute('aria-expanded') && button.tagName !== 'SUMMARY' && button.tagName !== 'A';
};

/** Around a piece with buttons of its own (the files, a suggestion): while the page is read-only their press does nothing. */
export function HeldWhileReadOnly({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  const held = useFieldsReadOnly();
  const stop = (e: SyntheticEvent): void => {
    if (!held || !changesSomething(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div
      {...(held ? { role: 'group', 'aria-label': label, 'aria-disabled': true } : {})}
      className={mergeClasses(held && styles.held)}
      onClickCapture={stop}
      onChangeCapture={stop}
    >
      {children}
    </div>
  );
}
