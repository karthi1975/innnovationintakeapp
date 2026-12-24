/**
 * AppDisclosure: progressive disclosure (HCI Simplicity, Structure). A native details/summary, so it is
 * keyboard and screen-reader operable without scripting. The title carries a count so the size of what is
 * inside is known before it is opened; `note` is a short state ("being written", "1 new").
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronRight16Regular } from '@fluentui/react-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { curve, duration } from '../../theme/motion.ts';
import { reducedNow } from '../motion/useReducedMotion.ts';
import { border, pad, radius } from './styles.ts';

export interface AppDisclosureProps {
  title: string;
  /** Shown after the title, for example "(4)". */
  count?: number | undefined;
  note?: string | undefined;
  /**
   * The starting state. It never closes the disclosure afterwards: if it turns true later and the person has not
   * opened or closed it themselves, it opens (content arrived); if it turns false, nothing happens.
   */
  defaultOpen?: boolean | undefined;
  /** Called when the person opens or closes it (for content that is only fetched once wanted). */
  onToggle?: ((open: boolean) => void) | undefined;
  /** Opt in: no border and no fill, for a fold inside a pane that is already a card. The `details` element and its line stay. */
  quiet?: boolean | undefined;
  /**
   * Opt in: held open with its line hidden from the eye. The `details` element and the line stay in the page (the line is read by a
   * screen reader and is no tab stop), because what is inside may be typed in and must not be rebuilt when this changes.
   */
  bare?: boolean | undefined;
  /**
   * Opt in, moment 7: what is inside opens in place (160 ms) and closes in place (120 ms), height and opacity only, and the arrow turns.
   * It is open at once and stays open until the close has finished; a press during a movement lets it go and applies at once. With
   * reduced motion nothing is made and it opens and closes as the browser does.
   */
  moves?: boolean | undefined;
  /** Opt in: the line is in regular weight, for an aside that should not read as a heading. */
  plain?: boolean | undefined;
  children: ReactNode;
}

const useStyles = makeStyles({
  root: {
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: brand.white,
    // The arrow points right when closed and down when open, in every fold (the `open` attribute is the browser's own).
    '&[open] > summary > svg:first-child': { transform: 'rotate(90deg)' },
  },
  summary: {
    ...textStyle.body,
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    cursor: 'pointer',
    fontWeight: tokens.fontWeightSemibold,
    minHeight: density.size.control,
    ...pad(density.gap.tight, density.pad.cardH),
    listStyleType: 'none',
    '::-webkit-details-marker': { display: 'none' },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
  },
  quiet: { ...border('transparent', '0'), ...radius('0'), backgroundColor: 'transparent' },
  // A fold with no box starts at the text's own left edge (its arrow lines up with the words above and below), not set in by the box's padding.
  quietSummary: { paddingLeft: '0', paddingRight: '0', paddingTop: '0', paddingBottom: '0' },
  quietBody: { paddingLeft: '0', paddingRight: '0' },
  summaryPlain: { fontWeight: tokens.fontWeightRegular },
  summaryHidden: { ...visuallyHidden },
  bodyBare: { ...pad('0', '0') },
  // Points right when closed and down when open (the arrow of the one folding line, in every fold of the app).
  chevron: { flexShrink: 0 },
  note: { marginLeft: 'auto', fontWeight: tokens.fontWeightRegular, color: brand.slateGray, ...textStyle.small },
  body: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...pad(density.gap.tight, density.pad.cardH), paddingBottom: density.pad.cardV },
});

export function AppDisclosure({ title, count, note, defaultOpen, onToggle, quiet, bare, moves, plain, children }: AppDisclosureProps) {
  const styles = useStyles();
  const ref = useRef<HTMLDetailsElement>(null);
  const touched = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const running = useRef<Animation | undefined>(undefined);
  // React would rewrite the `open` attribute on every change of the prop, which closes what the person left open.
  // The starting state is therefore given once; later changes are applied by hand and only ever open.
  const [initiallyOpen] = useState(defaultOpen === true || bare === true);
  useEffect(() => {
    const el = ref.current;
    if (defaultOpen === true && !touched.current && el && !el.open) el.open = true;
  }, [defaultOpen]);
  // A bare fold is held open. It stays open when it stops being bare (what is inside was just typed in).
  useEffect(() => {
    const el = ref.current;
    if (bare === true && el && !el.open) el.open = true;
  }, [bare]);
  return (
    <details
      ref={ref}
      className={mergeClasses(styles.root, (quiet === true || bare === true) && styles.quiet)}
      open={initiallyOpen}
      onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined}
    >
      <summary
        className={mergeClasses(styles.summary, (quiet === true || bare === true) && styles.quietSummary, bare === true && styles.summaryHidden, plain === true && styles.summaryPlain)}
        {...(bare === true ? { tabIndex: -1 } : {})}
        onClick={(e) => {
          if (bare === true) {
            e.preventDefault();
            return;
          }
          touched.current = true;
          const el = ref.current;
          const body = bodyRef.current;
          if (moves !== true || !el || !body || reducedNow() || typeof body.animate !== 'function') return;
          // A press during a movement: it is let go, and the press applies at once (the browser's own toggle).
          if (running.current) {
            running.current.cancel();
            running.current = undefined;
            return;
          }
          e.preventDefault();
          const opening = !el.open;
          const full = `${body.scrollHeight}px`;
          if (opening) el.open = true;
          const shut = { height: '0px', opacity: 0, overflow: 'hidden' };
          const wide = { height: full, opacity: 1, overflow: 'hidden' };
          const run = body.animate(opening ? [shut, wide] : [wide, shut], { duration: opening ? duration.fold : duration.foldClose, easing: opening ? curve.enter : curve.leave });
          running.current = run;
          run.onfinish = () => {
            run.cancel();
            running.current = undefined;
            if (!opening) el.open = false;
          };
        }}
      >
        <ChevronRight16Regular aria-hidden className={styles.chevron} />
        <span>{count === undefined ? title : `${title} (${count})`}</span>
        {note ? <span className={styles.note}>{note}</span> : null}
      </summary>
      <div ref={bodyRef} className={mergeClasses(styles.body, (quiet === true || bare === true) && styles.quietBody, bare === true && styles.bodyBare)}>
        {children}
      </div>
    </details>
  );
}
