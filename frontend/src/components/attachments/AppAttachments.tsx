/**
 * AppAttachments: the files of one request, wherever a request is shown (DESIGN-intake-ux 6.13).
 * The list (name, size, who and when, scan status in words, Download, Remove with confirmation) and, under it, adding a
 * file with its limits and the patient-information warning. Where the server has uploads switched off (D-43) it says why
 * and offers no way to add; files already there can still be opened and removed. Files belong to the request, not to a
 * question, and are never required.
 * HCI: Feedback, Perceptibility, Slips vs mistakes, Constraints, Learned helplessness, Equity.
 */
import { makeStyles } from '@fluentui/react-components';
import { allowedTypesInWords } from '@intake/shared/api/attachments';
import { useUploadFile } from '../../hooks/queries/useAttachments.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppMessageBar } from '../common/index.ts';
import { AppFileList } from './AppFileList.tsx';
import { AppFilesGate } from './AppFilesGate.tsx';
import { AppUploadControl } from './AppUploadControl.tsx';
import { UPLOADS_OFF_TITLE, UPLOADS_OFF_WHY } from './attachmentWords.ts';
import { useUploadSettings } from './useUploadSettings.ts';

export interface AppAttachmentsProps {
  submissionId: string;
  /** The reference (or title) of the request; it names the list. */
  requestName: string;
  /** Said under the add button, for example "The submitter will see this file." */
  audienceNote?: string | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, ...textStyle.body },
  small: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export function AppAttachments({ submissionId, requestName, audienceNote }: AppAttachmentsProps) {
  const styles = useStyles();
  const settings = useUploadSettings();
  const upload = useUploadFile(submissionId);
  return (
    <AppFilesGate submissionId={submissionId}>
      {(data) => (
        <div className={styles.root}>
          <AppFileList submissionId={submissionId} files={data.items} kinds={data.kinds} intakeRole={data.intakeRole} label={`Files on ${requestName}`} empty="No files have been added." />
          {data.items.some((f) => f.downloadable) ? <p className={styles.small}>Opened files are saved on this device.</p> : null}
          {data.available ? (
            data.canAdd ? (
            <AppUploadControl
              label="Choose a file"
              accessibleName={`Choose a file to add to ${requestName}`}
              acceptedInWords={data.limits.allowedInWords || allowedTypesInWords(data.limits.allowedExtensions)}
              extensions={data.limits.allowedExtensions}
              limits={data.limits}
              existing={data.items}
              phiWarning={settings.phiWarning}
              note={audienceNote}
              showTotals
              onUpload={(file, onProgress, signal) => upload(file, { onProgress, signal })}
            />
            ) : null
          ) : (
            <AppMessageBar intent="info" title={UPLOADS_OFF_TITLE}>
              {`${UPLOADS_OFF_WHY} Describe what the file would have shown in your answers instead.`}
            </AppMessageBar>
          )}
        </div>
      )}
    </AppFilesGate>
  );
}
