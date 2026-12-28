/**
 * AppFilesDisclosure: "Files" as a closed disclosure on a screen that has other work to do (the intake form, the
 * request page, the analyst workspace, the reviewer's page). The files are read only when it is first opened, so a
 * screen that never opens it asks for nothing. Its count is the one the screen already knew until the list is read,
 * then the list's own count.
 */
import { useState } from 'react';
import { useAttachments } from '../../hooks/queries/useAttachments.ts';
import { AppDisclosure } from '../common/index.ts';
import { AppAttachments } from './AppAttachments.tsx';
import { countedFiles } from './attachmentWords.ts';

export interface AppFilesDisclosureProps {
  submissionId: string;
  requestName: string;
  title?: string | undefined;
  /** The number of files the screen already knows, shown until the list is read. */
  initialCount?: number | undefined;
  /** A short state beside the title, for example "optional". */
  note?: string | undefined;
  audienceNote?: string | undefined;
  defaultOpen?: boolean | undefined;
  /** Opt in: the fold as a plain row (no box), like the other folds of the request page. */
  plain?: boolean | undefined;
}

export function AppFilesDisclosure({ submissionId, requestName, title = 'Files', initialCount, note, audienceNote, defaultOpen, plain }: AppFilesDisclosureProps) {
  const [opened, setOpened] = useState(defaultOpen === true);
  const files = useAttachments(submissionId, opened);
  const count = files.data ? countedFiles(files.data.items) : initialCount;
  return (
    <AppDisclosure quiet={plain} plain={plain} title={title} count={count} note={note} defaultOpen={defaultOpen} onToggle={(open) => open && setOpened(true)}>
      {opened ? <AppAttachments submissionId={submissionId} requestName={requestName} audienceNote={audienceNote} /> : null}
    </AppDisclosure>
  );
}
