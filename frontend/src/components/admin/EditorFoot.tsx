/**
 * EditorFoot: the foot of the editor page. It stays in view at the bottom, so the one main button, the save line and the reason publishing is
 * unavailable are always seen. "Publish…" opens the plan in place above it (`PublishStep`). Publishing is impossible while an edit is not saved,
 * failed, or in conflict, and while errors are open or nothing changed, with the reason in words beside it.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useRef, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { pad } from '../common/styles.ts';
import { PublishStep, type PublishNote, type PublishStepProps } from './PublishStep.tsx';

export interface EditorFootProps {
  /** The save line (AppSaveStatus, or words when nothing was sent). */
  status: ReactNode;
  errorsCount: number;
  changes: number;
  /** Why an edit stands in the way: not saved yet, failed, or in conflict. Null when none. */
  editBlock: string | null;
  open: boolean;
  onOpen: () => void;
  onDiscard: () => void;
  step: Omit<PublishStepProps, keyof PublishNote | 'blockedText'> & PublishNote;
}

const useStyles = makeStyles({
  foot: {
    position: 'sticky',
    bottom: 0,
    zIndex: 10,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    backgroundColor: brand.white,
    ...pad(density.pad.cardV, density.pad.cardH),
    borderTopWidth: tokens.strokeWidthThin,
    borderTopStyle: 'solid',
    borderTopColor: brand.saltFlat,
    // A step taller than the window scrolls inside the foot, so the buttons under it can always be reached.
    maxHeight: '70dvh',
    overflowY: 'auto',
  },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.inline },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  standing: { ...textStyle.small, margin: 0, color: brand.slateGray },
});

/** The sentence that says why Publish… cannot be pressed, or null. */
export function publishBlock({ errorsCount, changes, editBlock }: Pick<EditorFootProps, 'errorsCount' | 'changes' | 'editBlock'>): string | null {
  if (editBlock !== null) return editBlock;
  if (errorsCount > 0) return `Publishing is unavailable while ${errorsCount} ${errorsCount === 1 ? 'error is' : 'errors are'} open. See Checks.`;
  return changes === 0 ? 'There is nothing to publish yet.' : null;
}

export function EditorFoot({ status, errorsCount, changes, editBlock, open, onOpen, onDiscard, step }: EditorFootProps) {
  const styles = useStyles();
  const block = publishBlock({ errorsCount, changes, editBlock });
  // Cancel gives the keyboard back to the button that opened the step.
  const opener = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  useEffect(() => {
    if (!open && back.current) {
      back.current = false;
      opener.current?.querySelector('button')?.focus();
    }
  }, [open]);
  return (
    <div className={styles.foot}>
      {open ? (
        <PublishStep
          {...step}
          blockedText={editBlock}
          onCancel={() => {
            back.current = true;
            step.onCancel();
          }}
        />
      ) : null}
      <div className={styles.row}>
        <div>{status}</div>
        <div className={styles.actions}>
          <AppButton variant="secondary" onClick={onDiscard}>
            Discard draft…
          </AppButton>
          {open ? null : (
            <div ref={opener}>
              <AppButton
                variant="primary"
                aria-describedby={block ? 'publish-blocked' : undefined}
                disabledFocusable={block !== null}
                onClick={block !== null ? undefined : onOpen}
              >
                Publish…
              </AppButton>
            </div>
          )}
        </div>
      </div>
      {open ? null : <p className={styles.standing}>Changes apply only to requests started after you publish.</p>}
      {block !== null && !open ? (
        <p id="publish-blocked" className={styles.standing}>
          {block}
        </p>
      ) : null}
    </div>
  );
}
