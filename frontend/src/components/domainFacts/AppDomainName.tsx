/**
 * AppDomainName: an IT domain's name that one can press. It opens `AppDomainFacts` in a small box beside it: why the domain is needed,
 * who has it, what it said. The name is a real button (Enter and Space open it), Escape and "Close" shut it, and the cursor goes back to
 * the name. The box is named by its title. A press on a reason is given to the page (`onReason`) and closes the box, so the page can show
 * the words in the request (D-98 moment 4).
 */
import { makeStyles, Popover, PopoverSurface, PopoverTrigger, tokens } from '@fluentui/react-components';
import { useEffect, useId, useRef, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppInlineButton } from '../common/AppInlineButton.tsx';
import { brand } from '../../theme/colors.ts';
import { border as edge, surface, text } from '../../theme/semantic.ts';
import { AppDomainFacts, type AppDomainFactsProps, type DomainReasonRef } from './AppDomainFacts.tsx';

export type AppDomainNameProps = AppDomainFactsProps;

const useStyles = makeStyles({
  surface: {
    ...pad(density.pad.cardV, density.pad.cardH),
    ...border(edge.quiet),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: surface.card,
    color: text.primary,
    boxShadow: tokens.shadow16,
    width: density.width.side,
    maxWidth: `calc(100vw - ${tokens.spacingHorizontalXXL})`,
    boxSizing: 'border-box',
    display: 'grid',
    rowGap: density.gap.field,
  },
  // The name leads: dark, regular, with a thin quiet underline. Teal is for the reasons beside it.
  name: {
    font: 'inherit',
    color: text.primary,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'start',
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    textDecorationLine: 'underline',
    textDecorationThickness: tokens.strokeWidthThin,
    textDecorationColor: tokens.colorNeutralStroke1,
    textUnderlineOffset: tokens.strokeWidthThickest,
    ':hover': { textDecorationColor: text.primary },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  head: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    columnGap: density.gap.inline,
  },
  title: {
    ...textStyle.heading,
    margin: 0,
    ':focus-visible': { outlineStyle: 'none' },
  },
});

export function AppDomainName({ facts, now, onReason }: AppDomainNameProps) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      title.current?.focus({ preventScroll: true });
      return undefined;
    }
    if (!wasOpen.current) return undefined;
    wasOpen.current = false;
    // Closed by any road: once the box has left, the cursor goes back to the name, unless the page already put it somewhere (a press on a reason).
    const t = window.setTimeout(() => {
      if (document.activeElement === null || document.activeElement === document.body) name.current?.querySelector('button')?.focus();
    }, 0);
    return () => window.clearTimeout(t);
  }, [open]);
  const give =
    onReason === undefined
      ? undefined
      : (ref: DomainReasonRef) => {
          setOpen(false);
          onReason(ref);
        };
  return (
    <span ref={name}>
      <Popover
        open={open}
        onOpenChange={(_, d) => setOpen(d.open)}
        trapFocus
        positioning={{
          position: 'below',
          align: 'start',
          autoSize: 'height-always',
          overflowBoundaryPadding: 12,
          flipBoundary: 'clippingParents',
        }}
      >
        <PopoverTrigger disableButtonEnhancement>
          <button
            type="button"
            className={styles.name}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={`${facts.label}: why, and ${facts.audience === 'staff' ? 'who has it' : 'where it stands'}`}
          >
            {facts.label}
          </button>
        </PopoverTrigger>
        <PopoverSurface className={styles.surface} aria-labelledby={titleId} aria-label={undefined}>
          <div className={styles.head}>
            <h2 id={titleId} ref={title} tabIndex={-1} className={styles.title}>
              {facts.label}
            </h2>
            <AppInlineButton onClick={() => setOpen(false)}>Close</AppInlineButton>
          </div>
          <AppDomainFacts facts={facts} now={now} onReason={give} />
        </PopoverSurface>
      </Popover>
    </span>
  );
}
