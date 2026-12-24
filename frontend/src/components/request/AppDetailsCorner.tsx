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
import { useState, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton } from '../common/AppButton.tsx';
import { AppDialog } from '../common/AppDialog.tsx';

export interface AppDetailsCornerProps {
  /** What the page puts in the box. */
  children: ReactNode;
  /** Short words after "Details" on the button ("2 similar requests"), so the person knows what is inside before opening. */
  hint?: string | undefined;
  /** The button and the box's name. Default "Details". */
  label?: string | undefined;
}

const useStyles = makeStyles({
  hint: { ...textStyle.small, color: brand.slateGray, marginLeft: density.gap.inline },
  said: { ...visuallyHidden },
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

export function AppDetailsCorner({ children, hint, label = 'Details' }: AppDetailsCornerProps) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
        {hint === undefined ? null : (
          <>
            <span className={styles.said}>, </span>
            <span className={styles.hint}>{hint}</span>
          </>
        )}
      </AppButton>
      <AppDialog open={open} modalType="modal" onOpenChange={(_, data) => setOpen(data.open)}>
        <DialogSurface aria-label={label}>
          <DialogBody>
            <DialogTitle>{label}</DialogTitle>
            <DialogContent className={styles.content}>{children}</DialogContent>
            <DialogActions>
              <AppButton variant="ghost" onClick={() => setOpen(false)}>
                Close
              </AppButton>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </AppDialog>
    </>
  );
}
