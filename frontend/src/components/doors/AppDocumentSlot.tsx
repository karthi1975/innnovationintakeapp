/**
 * AppDocumentSlot: the place to add a document an IT domain asks for (ARCH-door-requirements 4.3, D16), right where it
 * is asked for. It says what kind of document it is and which file types it takes before anything is chosen; lists the
 * files already added for that kind with their scan status in words; and adds a file tagged with the kind. One file of
 * a kind counts for every IT domain that asks for that kind, and the slot says so.
 *
 * Who may add, and when, is the server's call; its refusal (for example a wrong type) is shown in its own words.
 * Where uploads are off (D-43) there is no upload control: the slot offers "Record where it is kept" when the server
 * lets this person, and otherwise says to ask the analyst to waive the requirement, so it is never a dead end.
 * HCI: Feedback, Perceptibility, Learned helplessness, Constraints.
 */
import { makeStyles } from '@fluentui/react-components';
import { allowedTypesInWords } from '@intake/shared/api/attachments';
import { COORDINATOR_LABEL } from '@intake/shared/policy/roleLabel';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import { useState } from 'react';
import { useUploadFile } from '../../hooks/queries/useAttachments.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppFileList } from '../attachments/AppFileList.tsx';
import { AppFilesGate } from '../attachments/AppFilesGate.tsx';
import { AppUploadControl } from '../attachments/AppUploadControl.tsx';
import { UPLOADS_OFF_TITLE, UPLOADS_OFF_WHY } from '../attachments/attachmentWords.ts';
import { useUploadSettings } from '../attachments/useUploadSettings.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { AppRecordKeptDialog } from './AppRecordKeptDialog.tsx';

/** The kind of document the slot takes, as the definition names it. */
export interface DocumentKindView {
  id: string;
  label: string;
  description: string;
  acceptedExtensions: readonly string[];
}

export interface AppDocumentSlotProps {
  submissionId: string;
  /** The reference (or title) of the request. */
  requestName: string;
  requirement: DoorRequirementView;
  /** The kind's id: the files shown and added here are the ones tagged with it. */
  kindId: string;
  /** What the kind is called and takes, when the screen was told. Without it the server still checks the types. */
  kind?: DocumentKindView | undefined;
  /** The fewest files that satisfy the requirement. */
  minFiles: number;
  /** The other IT domain requirements that ask for the same kind of document, by name. */
  sharedWith: readonly string[];
  /** Records where the document is kept (the fallback while uploads are off). */
  onRecordKept: (location: string, reason: string) => Promise<void>;
  describeError?: ((error: unknown) => string) | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  small: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  line: { margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, paddingTop: density.gap.tight },
});

/** "Security, Compliance and Applications". */
const sayList = (names: readonly string[]): string => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function AppDocumentSlot({ submissionId, requestName, requirement, kindId, kind, minFiles, sharedWith, onRecordKept, describeError }: AppDocumentSlotProps) {
  const styles = useStyles();
  const settings = useUploadSettings();
  const upload = useUploadFile(submissionId);
  const [recording, setRecording] = useState(false);
  const record = requirement.actions.recordElsewhere;
  const canWaive = requirement.actions.waive?.allowed === true;

  return (
    <div className={styles.root}>
      {kind ? (
        <p className={styles.line}>
          {kind.label}
          {kind.description ? <span className={styles.small}>{` ${kind.description}`}</span> : null}
        </p>
      ) : null}
      <AppFilesGate submissionId={submissionId}>
        {(data) => {
          const files = data.items.filter((f) => f.documentKindId === kindId);
          return (
            <>
              <p className={styles.small}>{minFiles === 1 ? 'One file is needed.' : `${minFiles} files are needed.`}</p>
              <AppFileList submissionId={submissionId} files={files} kinds={data.kinds} intakeRole={data.intakeRole} label={`Files for ${requirement.label}`} empty="No file has been added for this yet." />
              {files.length > 0 && sharedWith.length > 0 ? <p className={styles.small}>{`These files also count for ${sayList(sharedWith)}, which ask for the same document.`}</p> : null}
              {data.available ? (
                data.canAdd ? (
                <AppUploadControl
                  label="Choose a file"
                  accessibleName={`Choose a file for ${requirement.label}`}
                  acceptedInWords={kind ? allowedTypesInWords(kind.acceptedExtensions) : data.limits.allowedInWords}
                  extensions={kind ? kind.acceptedExtensions : data.limits.allowedExtensions}
                  limits={data.limits}
                  existing={data.items}
                  kind={kind ? { label: kind.label, acceptedExtensions: kind.acceptedExtensions } : undefined}
                  phiWarning={settings.phiWarning}
                  onUpload={(file, onProgress, signal) => upload(file, { documentKindId: kindId, onProgress, signal })}
                />
                ) : null
              ) : (
                <AppMessageBar intent="info" title={UPLOADS_OFF_TITLE}>
                  <p className={styles.line}>{UPLOADS_OFF_WHY}</p>
                  {record?.allowed === true ? (
                    <>
                      <p className={styles.line}>Say where the document is kept instead.</p>
                      <div className={styles.actions}>
                        <AppButton variant="secondary" aria-label={`Record where ${requirement.label} is kept`} onClick={() => setRecording(true)}>
                          Record where it is kept…
                        </AppButton>
                      </div>
                    </>
                  ) : (
                    <p className={styles.line}>
                      {`${record && record.reasons.length > 0 ? `${record.reasons.join(' ')} ` : ''}${
                        canWaive ? 'If the document is not needed, waive it with a reason.' : `Ask ${data.intakeRole === COORDINATOR_LABEL ? 'the intake coordinator' : 'the analyst'} to waive it if the document is not needed.`
                      }`}
                    </p>
                  )}
                </AppMessageBar>
              )}
            </>
          );
        }}
      </AppFilesGate>
      {recording ? (
        <AppRecordKeptDialog
          requirementLabel={requirement.label}
          requestName={requestName}
          describeError={describeError}
          onCancel={() => setRecording(false)}
          onConfirm={async (location, reason) => {
            await onRecordKept(location, reason);
            setRecording(false);
          }}
        />
      ) : null}
    </div>
  );
}
