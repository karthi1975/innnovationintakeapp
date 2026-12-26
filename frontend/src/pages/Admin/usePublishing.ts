/** The publish step of the editor page: whether it is open, the note and tick it keeps, why an edit stands in its way, and how a publish (or a lost answer) is settled. */
import type { AdminTypeSummary, PublishResponse } from '@intake/shared/api/admin';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { LintIssue } from '@intake/shared/lint/index';
import type { Settled } from '../../components/admin/PublishStep.tsx';
import type { DraftEditor } from '../../components/admin/draftEditor.ts';
import { adminService } from '../../services/adminService.ts';

export function usePublishing(
  typeId: string,
  type: AdminTypeSummary,
  editor: DraftEditor,
  setDone: (words: string) => void,
  me: string | undefined,
  warnings: readonly LintIssue[],
) {
  const qc = useQueryClient();
  const [publishing, setPublishing] = useState(false);
  // The note and the tick belong to the page, so leaving the step and coming back keeps them.
  const [note, setNote] = useState('');
  // The tick belongs to the exact list of warnings it was given for: when the list changes, it is not ticked any more.
  const warningsKey = warnings.map((w) => `${w.rule}|${w.path}|${w.message}`).join('\n');
  const [tickedFor, setTickedFor] = useState<string | null>(null);
  const acknowledged = tickedFor === warningsKey;
  const setAcknowledged = (on: boolean): void => setTickedFor(on ? warningsKey : null);
  const nextVersion = (type.publishedVersion ?? 0) + 1;
  const unsaved = editor.status?.kind === 'saving' || editor.status?.kind === 'retrying' || editor.status?.kind === 'failed';
  const editBlock = editor.conflict
    ? 'Choose what to do with the change that conflicts first.'
    : editor.status?.kind === 'failed'
      ? 'An edit was not saved. Try again before you publish.'
      : unsaved
        ? 'Your last edit is still being saved.'
        : null;

  // The form is open to the person meanwhile: what they typed or could not save since stays, and is saved on the new draft.
  const onPublished = (res: PublishResponse): void => {
    void editor.takeNew(res.draft);
    setPublishing(false);
    reset();
    setDone(`Published ${type.label} version ${res.version}. Requests already started keep their version; new requests use version ${res.version}.`);
  };
  // After a lost answer: read the draft, the types and the versions again. The version with this press's number is this person's only when they made it
  // (their name, and the note they wrote); another administrator's version with that number is said as theirs, and this publish was not done.
  const settle = async (version: number): Promise<Settled> => {
    try {
      const [d, t, v] = await Promise.all([adminService.getDraft(typeId), adminService.listTypes(), adminService.versions(typeId)]);
      const now = t.items.find((x) => x.id === typeId);
      void qc.invalidateQueries({ queryKey: ['admin'] });
      const found = v.items.find((x) => x.version === version);
      if (!found || !d.draft || !now || (now.publishedVersion ?? 0) < version) return { kind: 'none' };
      if (found.publishedBy === me && found.notes.trim() === note.trim()) {
        onPublished({ typeId, version, publishedAt: found.publishedAt, warnings: [], diffCounts: { added: 0, removed: 0, changed: 0 }, draft: d.draft });
        return { kind: 'mine' };
      }
      await editor.takeNew(d.draft);
      return { kind: 'other', version, by: found.publishedBy };
    } catch {
      return { kind: 'unread' };
    }
  };

  /** Reads the draft again, keeping what is not saved yet. It says whether it could be read. */
  const readAgain = async (): Promise<boolean> => {
    try {
      const r = await adminService.getDraft(typeId);
      if (r.draft) await editor.takeNew(r.draft);
      return r.draft !== null;
    } catch {
      return false;
    }
  };

  const reset = (): void => {
    setNote('');
    setTickedFor(null);
  };
  return { publishing, setPublishing, note, setNote, acknowledged, setAcknowledged, nextVersion, unsaved, editBlock, onPublished, settle, readAgain, reset };
}
