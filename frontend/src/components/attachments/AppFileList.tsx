/**
 * AppFileList: the rows of a set of files, and what happens when one is opened or removed. Shared by the Files area
 * and a document slot, so a file behaves the same wherever it is shown. Opening asks the server for a short-lived link
 * (the read rule is checked again there). Removal asks first, naming the file, and asks for a reason from someone who
 * must give one. The result of each is said in a polite live region.
 */
import { makeStyles } from '@fluentui/react-components';
import type { AttachmentDto, AttachmentKindView } from '@intake/shared/api/attachments';
import { useEffect, useRef, useState } from 'react';
import { useAttachmentActions } from '../../hooks/queries/useAttachments.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppFileRow } from './AppFileRow.tsx';
import { AppRemoveFileDialog } from './AppRemoveFileDialog.tsx';
import { AppRetagFile } from './AppRetagFile.tsx';
import { describeAttachmentError } from './attachmentWords.ts';
import { linkOpener } from './linkOpener.ts';

export interface AppFileListProps {
  submissionId: string;
  files: readonly AttachmentDto[];
  /** Names the list for assistive technology ("Files on INN-2026-0007"). */
  label: string;
  /** Said when there are no files. */
  empty: string;
  /** The kinds of document of this request type, for changing a file's kind. */
  kinds?: readonly AttachmentKindView[] | undefined;
  /** What the person who handles this request is called (`ListAttachmentsResponse.intakeRole`). */
  intakeRole?: string | undefined;
}

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  empty: { margin: 0, ...textStyle.body },
  live: { margin: 0 },
});

export function AppFileList({ submissionId, files, label, empty, kinds, intakeRole }: AppFileListProps) {
  const styles = useStyles();
  const actions = useAttachmentActions(submissionId);
  const [removing, setRemoving] = useState<AttachmentDto | null>(null);
  const [retagging, setRetagging] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [said, setSaid] = useState('');
  const region = useRef<HTMLDivElement>(null);
  const statuses = useRef<Map<string, string> | null>(null);

  // A file that finishes its virus check is announced, since nobody is told by the page moving.
  useEffect(() => {
    const before = statuses.current;
    statuses.current = new Map(files.map((f) => [f.id, f.status]));
    if (!before) return;
    // What was said about an earlier file does not stay beside a new one.
    if (files.some((f) => !before.has(f.id))) setSaid('');
    for (const f of files) {
      const was = before.get(f.id);
      if (was !== 'scanning' && was !== 'uploading') continue;
      if (f.status === 'clean') setSaid(`${f.displayName} is ready`);
      else if (f.status === 'infected') setSaid(`${f.displayName} was blocked by the virus check`);
    }
  }, [files]);

  const open = async (file: AttachmentDto): Promise<void> => {
    setOpening(file.id);
    setProblems((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== file.id)));
    try {
      const link = await actions.download.mutateAsync(file.id);
      linkOpener.open(link.url, link.fileName);
      setSaid(`${file.displayName} is being saved to this device.`);
    } catch (error) {
      setProblems((p) => ({ ...p, [file.id]: `${file.displayName} could not be opened. ${describeAttachmentError(error)}` }));
    } finally {
      setOpening(null);
    }
  };

  return (
    <div ref={region} tabIndex={-1}>
      {files.length === 0 ? (
        <p className={styles.empty}>{empty}</p>
      ) : (
        <ul className={styles.list} aria-label={label}>
          {files.map((f) => (
            <AppFileRow
              key={f.id}
              file={f}
              opening={opening === f.id}
              problem={problems[f.id]}
              onDownload={(x) => void open(x)}
              onRemove={setRemoving}
              kinds={kinds}
              intakeRole={intakeRole}
              onRetag={(x) => setRetagging(x.id)}
              retagForm={
                retagging === f.id && kinds ? (
                  <AppRetagFile
                    file={f}
                    kinds={kinds}
                    onCancel={() => setRetagging(null)}
                    onSave={async (kindId) => {
                      await actions.retag.mutateAsync({ aid: f.id, body: { documentKindId: kindId } });
                      setSaid(`The kind of ${f.displayName} was changed.`);
                      setRetagging(null);
                    }}
                  />
                ) : undefined
              }
            />
          ))}
        </ul>
      )}
      <div role="status" aria-live="polite" className={styles.live}>
        {said}
      </div>
      {removing ? (
        <AppRemoveFileDialog
          fileName={removing.displayName}
          reasonRequired={removing.reasonRequired}
          onCancel={() => setRemoving(null)}
          onConfirm={async (reason) => {
            await actions.remove.mutateAsync({ aid: removing.id, body: reason === undefined ? {} : { reason } });
            setSaid(`${removing.displayName} was removed.`);
            setRemoving(null);
            region.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
