/**
 * AppRetagFile: change the kind of document a file is tagged as. Opened from "Change the kind of <file>"; the choices are
 * the kinds the request type uses and "No kind". The server decides whether the kind suits the file (its accepted types) and
 * its refusal is shown in its own words, with the old kind kept (HCI Tolerance, Slips vs mistakes, Feedback).
 */
import { makeStyles } from '@fluentui/react-components';
import type { AttachmentDto, AttachmentKindView } from '@intake/shared/api/attachments';
import { useId, useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppMessageBar, AppRadioGroup } from '../common/index.ts';
import { describeAttachmentError } from './attachmentWords.ts';

export interface AppRetagFileProps {
  file: AttachmentDto;
  kinds: readonly AttachmentKindView[];
  /** Saves the choice (`null` is "No kind"). A rejection is shown here. */
  onSave: (kindId: string | null) => Promise<void>;
  onCancel: () => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, alignItems: 'flex-start', ...textStyle.body },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

export function AppRetagFile({ file, kinds, onSave, onCancel }: AppRetagFileProps) {
  const styles = useStyles();
  const uid = useId();
  const [value, setValue] = useState<string>(file.documentKindId ?? '');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (): Promise<void> => {
    if (busy) return;
    setFailure(null);
    setBusy(true);
    try {
      await onSave(value === '' ? null : value);
    } catch (error) {
      setFailure(describeAttachmentError(error));
      setBusy(false);
    }
  };

  return (
    <div className={styles.root} role="group" aria-labelledby={`${uid}-h`}>
      <span id={`${uid}-h`} hidden>{`Change the kind of ${file.displayName}`}</span>
      <AppRadioGroup
        label={`Kind of document for ${file.displayName}`}
        options={[{ value: '', label: 'No kind' }, ...kinds.map((k) => ({ value: k.id, label: k.label }))]}
        value={value}
        onChange={setValue}
      />
      {failure ? (
        <div role="alert">
          <AppMessageBar intent="error" title="The kind was not changed.">
            {failure}
          </AppMessageBar>
        </div>
      ) : null}
      <div className={styles.actions}>
        <AppButton variant="primary" aria-label={`Save the kind of ${file.displayName}`} disabledFocusable={busy} onClick={() => void save()}>
          Save
        </AppButton>
        <AppButton variant="ghost" aria-label={`Keep the kind of ${file.displayName}`} onClick={onCancel}>
          Cancel
        </AppButton>
      </div>
    </div>
  );
}
