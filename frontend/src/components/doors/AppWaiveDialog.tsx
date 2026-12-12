/**
 * AppWaiveDialog: waive a requirement, or undo a waiver, with a reason. The button names the requirement and the
 * request ("Waive HECVAT for INN-2026-0007"), so the wrong one is hard to press (HCI Slips vs mistakes). The reason
 * is required, is logged, and is shown to staff (and to the submitter when the requirement lets them see it).
 */
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';

export interface AppWaiveDialogProps {
  mode: 'waive' | 'unwaive';
  requirementLabel: string;
  /** The reference (or title) of the request. */
  requestName: string;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
}

export function AppWaiveDialog({ mode, requirementLabel, requestName, onCancel, onConfirm, describeError }: AppWaiveDialogProps) {
  const waive = mode === 'waive';
  return (
    <AppReasonDialog
      title={`${waive ? 'Waive' : 'Undo the waiver of'} ${requirementLabel}: ${requestName}`}
      intro={
        <p style={{ margin: 0 }}>
          {waive
            ? 'The request goes on without this. The reason is kept in the history and the intake team can read it.'
            : 'The request needs this again. The reason is kept in the history.'}
        </p>
      }
      reasonLabel={waive ? 'Why is it not needed?' : 'Why is it needed again?'}
      confirmLabel={waive ? `Waive ${requirementLabel} for ${requestName}` : `Undo the waiver of ${requirementLabel} for ${requestName}`}
      variant={waive ? 'danger' : 'primary'}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...(describeError ? { describeError } : {})}
    />
  );
}
