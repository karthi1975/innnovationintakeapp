/**
 * AppRequestPane: the request, with the questions short or full (ARCH-all-screens S10, ADR-S4).
 *
 *   <AppRequestPane groups={groups} answers={answers} titleFor={readerTitle} heading="The request" />
 *
 * It is `AppRequestReader` and one button above it, "Show full questions" (and "Show short questions" when full are shown). Short (the start): each answer is named by the question's
 * `shortLabel` (at most 24 characters), and by the full question where it has none. Full: the full questions.
 * The toggle changes only the names. The mark, the one polite line and the focus stay as they were, and the row that was at the top of
 * the scroll box stays at the top, so the person keeps their place. Finding and marking words is the reader's job, not this part's.
 * The button is drawn only when some drawn question has a short name that differs from its question. Nothing here moves by itself, so reduced motion changes nothing.
 */
import { makeStyles } from '@fluentui/react-components';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { density } from '../../theme/density.ts';
import { AppButton } from '../common/AppButton.tsx';
import { AppRequestReader, type AppRequestReaderProps } from '../evidence/AppRequestReader.tsx';
import { scrollParent } from '../evidence/paneScroll.ts';

export interface AppRequestPaneProps extends Omit<AppRequestReaderProps, 'short'> {
  /** Start with the short questions (default) or the full ones. */
  startShort?: boolean | undefined;
  /** Opt in: draw the toggle in this element (the page's heading row) instead of above the list. */
  toggleSlot?: HTMLElement | null | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  bar: { display: 'flex', justifyContent: 'flex-end' },
});

/** The first answer row whose bottom edge is below the top of the scroll box: the one the person is reading. */
function topRow(root: HTMLElement, box: HTMLElement): { id: string; offset: number } | null {
  const edge = box.getBoundingClientRect().top;
  for (const row of Array.from(root.querySelectorAll<HTMLElement>('[data-question-id]'))) {
    const r = row.getBoundingClientRect();
    if (r.bottom > edge) return { id: row.dataset['questionId'] ?? '', offset: r.top - edge };
  }
  return null;
}

export function AppRequestPane({ startShort = true, toggleSlot, ...reader }: AppRequestPaneProps) {
  const styles = useStyles();
  const [short, setShort] = useState(startShort);
  const rootRef = useRef<HTMLDivElement>(null);
  const place = useRef<{ id: string; offset: number } | null>(null);

  const toggle = (): void => {
    const root = rootRef.current;
    const box = root === null ? null : scrollParent(root);
    place.current = root === null || box === null ? null : topRow(root, box);
    setShort((s) => !s);
  };

  // After the names changed, put the same row back at the same distance from the top of the box.
  useLayoutEffect(() => {
    const kept = place.current;
    place.current = null;
    const root = rootRef.current;
    const box = root === null ? null : scrollParent(root);
    if (kept === null || root === null || box === null) return;
    const row = Array.from(root.querySelectorAll<HTMLElement>('[data-question-id]')).find((el) => el.dataset['questionId'] === kept.id);
    if (row === undefined) return;
    const now = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (now !== kept.offset) box.scrollTop += now - kept.offset;
  }, [short]);

  // A button that changes nothing must not exist: it is drawn only when a question that is drawn has a different short name.
  const differs = reader.groups.some((g) => g.questions.some((qn) => isAnswered(reader.answers[qn.id]) && qn.shortLabel !== undefined && qn.shortLabel !== qn.label));
  const button = (
    <AppButton variant="ghost" onClick={toggle}>
      {short ? 'Show full questions' : 'Show short questions'}
    </AppButton>
  );
  return (
    <div className={styles.root} ref={rootRef}>
      {differs ? toggleSlot ? createPortal(button, toggleSlot) : <div className={styles.bar}>{button}</div> : null}
      <AppRequestReader {...reader} short={differs ? short : undefined} />
    </div>
  );
}
