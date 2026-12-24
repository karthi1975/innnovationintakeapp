/**
 * AppDetailsCorner: the "Details" corner box (ARCH-all-screens S10): everything about a request that is one press away and not on
 * the page itself (similar requests, files, history, PDF, other actions). It owns the box, not what is in it.
 *
 *   <AppDetailsCorner hint="2 similar requests">
 *     <AppSimilarRequests submissionId={id} />        // names itself: no section around it
 *     <AppFilesDisclosure submissionId={id} ... />    // names itself too
 *     <AppDetailsSection title="Other actions">...</AppDetailsSection>   // a section only for parts with no title of their own
 *   </AppDetailsCorner>
 *
 * The button reads "Details" (and the hint after it, when the page gives one), so its name starts with what is seen. One press opens
 * a box named "Details"; Escape or "Close" shuts it; the cursor goes back to the button (`AppDialog` does that, also when the page
 * changed meanwhile). The box fades like every dialog (Fluent's own, reduced motion honoured). Nothing is loaded here.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles } from '@fluentui/react-components';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton } from '../common/AppButton.tsx';
import { MARK } from '../progress/AppStateMark.tsx';
import { AppDialog } from '../common/AppDialog.tsx';

/** What a function given as children may do: shut the box, and run something once it is gone (a dialog that must not open over this one). */
export interface DetailsCornerApi {
  close: (then?: () => void) => void;
}

export interface AppDetailsCornerProps {
  /** What the page puts in the box. A function gets `close`, to shut the box and then run something. */
  children: ReactNode | ((api: DetailsCornerApi) => ReactNode);
  /** The "Details" button, so the page can put the cursor back on it. */
  buttonRef?: Ref<HTMLButtonElement> | undefined;
  /** Short words after "Details" on the button ("2 similar requests"), so the person knows what is inside before opening. */
  hint?: string | undefined;
  /** Opt in: a quiet button (no frame), as the approved pages have it. */
  quiet?: boolean | undefined;
  /** A mark beside "Details" when something inside wants a look (similar requests, for example). A screen reader hears ", worth a look". */
  mark?: boolean | undefined;
  /** The button and the box's name. Default "Details". */
  label?: string | undefined;
  /** Asked before the box shuts (Close, Escape, a press outside): a sentence keeps it open and is said inside (words typed in it would be lost). */
  guard?: (() => string | null) | undefined;
  /** Opens at once (the page started again with a step open in it). */
  startOpen?: boolean | undefined;
}

const useStyles = makeStyles({
  hint: { ...textStyle.small, color: brand.slateGray, marginLeft: density.gap.inline },
  said: { ...visuallyHidden },
  mark: { verticalAlign: 'middle', marginRight: density.gap.tight },
  content: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  section: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  sectionTitle: { ...textStyle.small, fontWeight: 600, color: brand.slateGray, margin: 0 },
});

/** One named part of the box. */
export function AppDetailsSection({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <section className={styles.section} aria-label={title}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

export function AppDetailsCorner({ children, hint, label = 'Details', buttonRef, quiet = false, mark = false, guard, startOpen = false }: AppDetailsCornerProps) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  // The box is gone: the cursor goes back to its button. (The dialog's own "give focus back" is a second try; in a real browser it can have noted an element inside the box.)
  const mine = useId();
  const wasOpen = useRef(false);
  // Opens on `startOpen` (the page started again with a step open in it), but only once the box of the page that went away is gone: two modal
  // boxes in one drawing leave the new one hidden from assistive technology and the cursor behind it (browser check G3).
  useEffect(() => {
    if (!startOpen) return undefined;
    const started = Date.now();
    let frame = 0;
    const wait = (): void => {
      if (document.querySelector('[role="dialog"]') === null || Date.now() - started > 1500) setOpen(true);
      else frame = requestAnimationFrame(wait);
    };
    frame = requestAnimationFrame(wait);
    return () => cancelAnimationFrame(frame);
  }, [startOpen]);
  useEffect(() => {
    if (wasOpen.current && !open) document.querySelector<HTMLElement>(`[data-details-corner="${mine}"]`)?.focus();
    wasOpen.current = open;
  }, [open, mine]);
  const tryClose = (): void => {
    const why = guard?.() ?? null;
    setHeld(why);
    if (why === null) setOpen(false);
  };
  const close = useCallback((then?: () => void) => {
    setOpen(false);
    if (then === undefined) return;
    // The box leaves after its fade: wait until it is gone from the page, so two dialogs are never there together.
    const started = Date.now();
    const wait = (): void => {
      if (document.querySelector('[role="dialog"]') === null || Date.now() - started > 1500) then();
      else requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
  }, []);
  return (
    <>
      <AppButton
        {...(buttonRef === undefined ? {} : { ref: buttonRef as never })}
        variant={quiet ? 'ghost' : 'secondary'}
        aria-haspopup="dialog"
        data-details-corner={mine}
        onClick={() => {
          setHeld(null);
          setOpen(true);
        }}
      >
        {mark ? (
          <>
            <svg aria-hidden="true" focusable="false" width={14} height={14} viewBox="0 0 14 14" className={styles.mark}>
              <path d="M7 1l6 6-6 6-6-6z" fill="none" stroke={MARK.again} strokeWidth={2} />
            </svg>{' '}
          </>
        ) : null}
        {label}
        {mark ? <span className={styles.said}>, worth a look</span> : null}
        {hint === undefined ? null : (
          <>
            <span className={styles.said}>, </span>
            <span className={styles.hint}>{hint}</span>
          </>
        )}
      </AppButton>
      {open ? (
        <AppDialog open modalType="modal" onOpenChange={(_, data) => (data.open ? setOpen(true) : tryClose())}>
          <DialogSurface aria-label={label}>
            <DialogBody>
              <DialogTitle>{label}</DialogTitle>
              <DialogContent className={styles.content}>
                {held === null ? null : <p role="status">{held}</p>}
                {typeof children === 'function' ? children({ close }) : children}
              </DialogContent>
              <DialogActions>
                <AppButton variant="ghost" onClick={tryClose}>
                  Close
                </AppButton>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </AppDialog>
      ) : null}
    </>
  );
}
