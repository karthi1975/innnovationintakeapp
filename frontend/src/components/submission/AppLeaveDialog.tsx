/**
 * AppLeaveDialog: asked before an in-app link would drop answers that are not saved yet (DESIGN-intake-ux
 * 6.16). "Stay" is the default; the unsaved answers exist only in this page (D-38).
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles } from '@fluentui/react-components';
import { AppButton, AppDialog } from '../common/index.ts';

const useStyles = makeStyles({ line: { marginTop: 0, marginBottom: 0 } });

export interface AppLeaveDialogProps {
  open: boolean;
  unsaved: number;
  /**
   * What is unsaved, in plain words without "your" ("reason", "note"), from `useUnsaved`. When given, the words name them: "Your reason and
   * your note are not saved." Without it the words count unsaved answers (the form).
   */
  names?: readonly string[] | undefined;
  onStay: () => void;
  onLeave: () => void;
}

const yours = (names: readonly string[]): string => {
  const list = names.map((n) => `your ${n}`);
  return list.length < 2 ? (list[0] ?? 'what you typed') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
};
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function AppLeaveDialog({ open, unsaved, names, onStay, onLeave }: AppLeaveDialogProps) {
  const styles = useStyles();
  const named = names !== undefined && names.length > 0;
  const many = named ? names.length > 1 : unsaved !== 1;
  const what = unsaved === 1 ? '1 unsaved answer' : `${unsaved} unsaved answers`;
  return (
    <AppDialog open={open} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{named ? `Leave and lose ${yours(names)}?` : `Leave and lose ${what}?`}</DialogTitle>
          <DialogContent>
            {named ? (
              <>
                <p className={styles.line}>{`${capital(yours(names))} ${many ? 'are' : 'is'} not saved.`}</p>
                <p className={styles.line}>{`This site does not keep unsaved text on your computer. If you leave now, ${many ? 'they are' : 'it is'} lost.`}</p>
              </>
            ) : (
              <>This site does not keep unsaved answers on your computer. If you leave now, {unsaved === 1 ? 'that answer is' : 'those answers are'} lost.</>
            )}
          </DialogContent>
          <DialogActions>
            <AppButton variant="primary" onClick={onStay}>
              Stay
            </AppButton>
            <AppButton variant="secondary" onClick={onLeave}>
              Leave
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
