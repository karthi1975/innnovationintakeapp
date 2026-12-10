/**
 * useDraftEditor: the editor's one door to the draft. Every change is ONE typed edit with the `baseRevision` the
 * last answer gave. The editor's own copy of the definition is updated at once with the shared `applyEdit` (so the
 * preview follows while the save is on its way); edits are sent one after the other because each needs the
 * revision the one before returned. When the server says the same item was changed by someone else (409), the
 * change is taken back, and the person chooses: see theirs, or reapply mine. Edits by others to other items are
 * merged in silently, with one polite notice.
 */
import type { AdminLintResponse, DraftView } from '@intake/shared/api/admin';
import { applyEdit, describeEntityKey, entityKeyOf, type DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import { useCallback, useRef, useState } from 'react';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import type { SaveStatus } from '../layout/index.ts';

export interface EditConflict {
  entity: string;
  /** The server's sentence, naming who changed it. */
  message: string;
  currentRevision: number | undefined;
  /** The change that was not saved. */
  mine: DefinitionEdit;
  /** "See theirs" was pressed: the editor now shows their version. */
  theirsShown: boolean;
}

export interface DraftEditor {
  definition: Definition;
  revision: number;
  entityRevs: DraftView['entityRevs'];
  status: SaveStatus | null;
  /** The server's last checks (it answers with them after each edit). */
  serverLint: AdminLintResponse | null;
  conflict: EditConflict | null;
  /** One polite line about changes made by someone else that are now in view. */
  notice: string | null;
  /** Why the last edit was refused, in words (nothing was saved). */
  problem: string | null;
  /** The entity key of the item edited last, for the preview to mark. */
  lastEdited: string | null;
  /** Send one typed edit. Resolves true when the server kept it. */
  send: (edit: DefinitionEdit) => Promise<boolean>;
  retry: () => void;
  seeTheirs: () => Promise<void>;
  reapplyMine: () => Promise<void>;
  dismissConflict: () => void;
  dismissNotice: () => void;
  /** Replace everything with what the server holds (after publish, discard or a reload). */
  adopt: (draft: DraftView) => void;
  setLintFromServer: (lint: AdminLintResponse) => void;
}

const clock = (): string => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function useDraftEditor(typeId: string, initial: DraftView, self: string | undefined): DraftEditor {
  const [definition, setDefinition] = useState<Definition>(initial.definition);
  const [revision, setRevisionState] = useState(initial.revision);
  const [entityRevs, setEntityRevs] = useState(initial.entityRevs);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [serverLint, setServerLint] = useState<AdminLintResponse | null>(null);
  const [conflict, setConflict] = useState<EditConflict | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lastEdited, setLastEdited] = useState<string | null>(null);
  const [failed, setFailed] = useState<DefinitionEdit | null>(null);

  const local = useRef<Definition>(initial.definition);
  const confirmed = useRef<Definition>(initial.definition);
  const rev = useRef(initial.revision);
  const pending = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const adopt = useCallback((draft: DraftView): void => {
    local.current = draft.definition;
    confirmed.current = draft.definition;
    rev.current = draft.revision;
    setDefinition(draft.definition);
    setRevisionState(draft.revision);
    setEntityRevs(draft.entityRevs);
  }, []);

  const post = useCallback(
    async (edit: DefinitionEdit): Promise<boolean> => {
      const base = rev.current;
      try {
        const res = await adminService.edit(typeId, { baseRevision: base, edit });
        rev.current = res.draft.revision;
        confirmed.current = res.draft.definition;
        pending.current -= 1;
        if (pending.current === 0) {
          local.current = res.draft.definition;
          setDefinition(res.draft.definition);
        }
        setRevisionState(res.draft.revision);
        setEntityRevs(res.draft.entityRevs);
        setServerLint(res.lint);
        setFailed(null);
        setStatus({ kind: 'saved', at: clock() });
        const others = Object.entries(res.draft.entityRevs).filter(([key, r]) => key !== res.entity && r.rev > base && r.by !== (self ?? res.draft.updatedBy));
        if (others.length > 0) {
          const who = [...new Set(others.map(([, r]) => r.by))].join(' and ');
          setNotice(`${who} also changed ${others.length === 1 ? 'another item' : `${others.length} other items`} while you were working. ${others.length === 1 ? 'It is' : 'They are'} included now.`);
        }
        return true;
      } catch (error) {
        pending.current -= 1;
        const f = toApiFailure(error);
        local.current = confirmed.current;
        setDefinition(confirmed.current);
        if (f.status === 409 && f.error?.entity !== undefined) {
          setConflict({ entity: f.error.entity, message: f.message, currentRevision: f.error.currentVersion, mine: edit, theirsShown: false });
          setStatus(null);
        } else if (f.status !== undefined && f.status < 500 && f.status !== 429 && f.status !== 408) {
          setProblem(`Not saved. ${f.message}`);
          setStatus(null);
        } else {
          setFailed(edit);
          setStatus({ kind: 'failed' });
        }
        return false;
      }
    },
    [typeId, self],
  );

  const send = useCallback(
    (edit: DefinitionEdit): Promise<boolean> => {
      const next = applyEdit(local.current, edit);
      if (!next.ok) {
        setProblem(`Not saved. ${next.message}`);
        return Promise.resolve(false);
      }
      setProblem(null);
      setConflict((c) => (c && c.entity === entityKeyOf(edit) ? null : c));
      local.current = next.definition;
      setDefinition(next.definition);
      setLastEdited(next.entity);
      setStatus({ kind: 'saving' });
      pending.current += 1;
      const run = chain.current.then(() => post(edit));
      chain.current = run;
      return run;
    },
    [post],
  );

  const retry = useCallback((): void => {
    if (failed) void send(failed);
  }, [failed, send]);

  const seeTheirs = useCallback(async (): Promise<void> => {
    const res = await adminService.getDraft(typeId);
    if (res.draft) adopt(res.draft);
    setConflict((c) => (c ? { ...c, theirsShown: true } : c));
  }, [typeId, adopt]);

  const reapplyMine = useCallback(async (): Promise<void> => {
    if (!conflict) return;
    const res = await adminService.getDraft(typeId);
    if (res.draft) adopt(res.draft);
    const mine = conflict.mine;
    setConflict(null);
    await send(mine);
  }, [conflict, typeId, adopt, send]);

  return {
    definition,
    revision,
    entityRevs,
    status,
    serverLint,
    conflict,
    notice,
    problem,
    lastEdited,
    send,
    retry,
    seeTheirs,
    reapplyMine,
    dismissConflict: () => setConflict(null),
    dismissNotice: () => setNotice(null),
    adopt,
    setLintFromServer: setServerLint,
  };
}

export { describeEntityKey };
