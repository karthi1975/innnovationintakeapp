/**
 * AppConflictDialog: shown when a save finds that someone else changed the same answer. Both
 * answers are shown in words and the person chooses; neither is lost silently (HCI Learned
 * helplessness: no dead end).
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles, tokens } from '@fluentui/react-components';
import { AppButton, AppDialog } from '../common/index.ts';

export interface AppConflictDialogProps {
  open: boolean;
  /** The question's label. */
  label: string;
  theirs: string;
  mine: string;
  onKeepTheirs: () => void;
  onKeepMine: () => void;
}

const useStyles = makeStyles({
  answer: { margin: 0, whiteSpace: 'pre-wrap', fontWeight: tokens.fontWeightSemibold },
  block: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXS, marginBottom: tokens.spacingVerticalM },
});

export function AppConflictDialog({ open, label, theirs, mine, onKeepTheirs, onKeepMine }: AppConflictDialogProps) {
  const styles = useStyles();
  return (
    <AppDialog open={open} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Someone else changed "${label}"`}</DialogTitle>
          <DialogContent>
            <div className={styles.block}>
              <span>Their answer</span>
              <p className={styles.answer}>{theirs || 'No answer'}</p>
            </div>
            <div className={styles.block}>
              <span>Your answer</span>
              <p className={styles.answer}>{mine || 'No answer'}</p>
            </div>
            <span>Choose which one to keep. The other is not saved.</span>
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onKeepTheirs}>
              Keep theirs
            </AppButton>
            <AppButton variant="primary" onClick={onKeepMine}>
              Keep mine
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
