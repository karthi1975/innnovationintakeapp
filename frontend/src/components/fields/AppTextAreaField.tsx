/**
 * longText: Field frame + Textarea that grows with its content, with the patient-details caption.
 *
 * On the one-screen AI page a suggestion can point at the words of the person's own idea it was drawn from:
 * `TextHighlightContext` carries that quote, and while it is set and found in the text, the words are marked
 * behind the box (a copy of the text under a transparent box, scrolled with it). The copy is hidden from
 * assistive technology; the quote itself is written out on the suggestion, so nothing depends on the mark.
 */
import { Textarea, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppFieldFrame, inputA11y } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asText } from './values.ts';

/** How tall the box is. A page whose one job is a long free-text answer (describe your idea) sets more. */
export const TextAreaRowsContext = createContext(4);

/** The words to mark in a long text answer, or null. Set by a page that shows suggestions beside the text. */
export const TextHighlightContext = createContext<string | null>(null);

const useStyles = makeStyles({
  wrap: { position: 'relative', width: '100%' },
  // The same box model as Fluent's medium textarea: 1 thin border, 6 / 12 inner padding, 14 / 20 text.
  mirror: {
    ...textStyle.body,
    fontFamily: tokens.fontFamilyBase,
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    boxSizing: 'border-box',
    paddingTop: `calc(${tokens.strokeWidthThin} + ${tokens.spacingVerticalSNudge})`,
    paddingBottom: `calc(${tokens.strokeWidthThin} + ${tokens.spacingVerticalSNudge})`,
    paddingLeft: `calc(${tokens.strokeWidthThin} + ${tokens.spacingHorizontalMNudge} + ${tokens.spacingHorizontalXXS})`,
    paddingRight: `calc(${tokens.strokeWidthThin} + ${tokens.spacingHorizontalMNudge} + ${tokens.spacingHorizontalXXS})`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    overflowX: 'hidden',
    overflowY: 'hidden',
    color: 'transparent',
    pointerEvents: 'none',
    backgroundColor: tokens.colorNeutralBackground1,
    borderTopLeftRadius: tokens.borderRadiusMedium,
    borderTopRightRadius: tokens.borderRadiusMedium,
    borderBottomLeftRadius: tokens.borderRadiusMedium,
    borderBottomRightRadius: tokens.borderRadiusMedium,
  },
  mark: { backgroundColor: tokens.colorPaletteYellowBackground2, color: 'transparent', borderTopLeftRadius: density.gap.tight, borderTopRightRadius: density.gap.tight, borderBottomLeftRadius: density.gap.tight, borderBottomRightRadius: density.gap.tight },
  box: { position: 'relative', width: '100%', backgroundColor: 'transparent' },
});

/** Where `quote` sits in `text`, ignoring case, or -1. */
export function findQuote(text: string, quote: string | null): number {
  if (!quote) return -1;
  const q = quote.trim();
  return q === '' ? -1 : text.toLowerCase().indexOf(q.toLowerCase());
}

export function AppTextAreaField({ question, value, onChange, onBlur, required, error, phiWarning, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const rows = useContext(TextAreaRowsContext);
  const quote = useContext(TextHighlightContext);
  const text = asText(value);
  const at = findQuote(text, quote);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Bring the marked words into view in the box, and keep the copy lined up with it.
  useLayoutEffect(() => {
    const mirror = mirrorRef.current;
    const mark = markRef.current;
    const box = wrapRef.current?.querySelector('textarea');
    if (!mirror || !mark || !box || at < 0) return;
    const target = Math.max(0, mark.offsetTop - box.clientHeight / 2);
    box.scrollTop = target;
    mirror.scrollTop = target;
  }, [at, quote]);

  return (
    <AppFieldFrame question={question} required={required} error={error} phiCaption={phiWarning} status={status} anchorId={anchorId}>
      {(a) => (
        <div ref={wrapRef} className={styles.wrap}>
          {at >= 0 ? (
            <div ref={mirrorRef} aria-hidden className={styles.mirror} data-quote-mirror="">
              {text.slice(0, at)}
              <mark ref={markRef} className={styles.mark}>
                {text.slice(at, at + (quote ?? '').trim().length)}
              </mark>
              {text.slice(at + (quote ?? '').trim().length)}
            </div>
          ) : null}
          <Textarea
            {...inputA11y(a)}
            rows={rows}
            resize="vertical"
            className={mergeClasses(at >= 0 && styles.box)}
            style={{ width: '100%' }}
            value={text}
            onChange={(_, d) => onChange(d.value === '' ? undefined : d.value)}
            onBlur={onBlur}
            onScroll={(e) => {
              if (mirrorRef.current) mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
            }}
          />
        </div>
      )}
    </AppFieldFrame>
  );
}
