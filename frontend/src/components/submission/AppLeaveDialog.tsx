/**
 * AppLeaveDialog: asked before an in-app link would drop answers that are not saved yet (DESIGN-intake-ux
 * 6.16). "Stay" is the default; the unsaved answers exist only in this page (D-38).
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { AppButton, AppDialog } from '../common/index.ts';

export interface AppLeaveDialogProps {
  open: boolean;
  unsaved: number;
  onStay: () => void;
  onLeave: () => void;
}

export function AppLeaveDialog({ open, unsaved, onStay, onLeave }: AppLeaveDialogProps) {
  const what = unsaved === 1 ? '1 unsaved answer' : `${unsaved} unsaved answers`;
  return (
    <AppDialog open={open} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Leave and lose ${what}?`}</DialogTitle>
          <DialogContent>
            This site does not keep unsaved answers on your computer. If you leave now, {unsaved === 1 ? 'that answer is' : 'those answers are'} lost.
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
