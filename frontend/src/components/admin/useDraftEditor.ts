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
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ADMIN_DRAFT_KEY } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import type { SaveStatus } from '../layout/index.ts';
import { clock, noticeWords, type DraftCore, type DraftEditor, type EditConflict, type Moved } from './draftEditor.ts';
import { answering, dismissConflict, keepTheirs, reapplyMine, retryFailed, seeTheirs, settled } from './heldEdits.ts';
import { postEdit } from './postEdit.ts';
import { isGone, joinWaiting, type Held } from './waiting.ts';
import { moment, type ScreenVersion, type TypingApi } from './typing.ts';

export function useDraftEditor(typeId: string, initial: DraftView, self: string | undefined): DraftEditor {
  const [definition, setDefinition] = useState<Definition>(initial.definition);
  const [revision, setRevisionState] = useState(initial.revision);
  const [entityRevs, setEntityRevs] = useState(initial.entityRevs);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [serverLint, setServerLint] = useState<AdminLintResponse | null>(null);
  const [heldList, setHeldList] = useState<Held[]>([]);
  const [noticeRaw, setNoticeRaw] = useState<string | { who: string; n: number } | null>(null);
  const [kept, setKept] = useState(0);
  const [resets, setResets] = useState<{ all: number; of: Record<string, number> }>({ all: 0, of: {} });
  const override = useRef<ScreenVersion | null>(null);
  const keptIds = useRef(new Set<string>());
  const [problem, setProblem] = useState<string | null>(null);
  const [lastEdited, setLastEdited] = useState<string | null>(null);
  const qc = useQueryClient();

  const local = useRef<Definition>(initial.definition);
  const confirmed = useRef<Definition>(initial.definition);
  const rev = useRef(initial.revision);
  const pending = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const held = useRef<Held[]>([]);
  const entityRevsRef = useRef(initial.entityRevs);
  const retrying = useRef(false);
  const answers = useRef(new Set<Promise<unknown>>());
  /** What the screen shows: the revision, and each item's revision there. Edits are judged against this, not against what replies carried. */
  const [shown, setShown] = useState({ rev: initial.revision, revs: initial.entityRevs as DraftView['entityRevs'] });
  const screen = useRef(shown);
  // Only once it is drawn: an edit sent between a reply and the next drawing was made against the old text.
  useLayoutEffect(() => {
    screen.current = shown;
  }, [shown]);
  /** The revision of each item as this editor last saved it. Its own saves are never a conflict for it. */
  const ownRev = useRef<Record<string, number>>({});
  const seqCounter = useRef(0);

  const commit = useCallback((list: Held[]): void => {
    held.current = [...list].sort((x, y) => x.seq - y.seq);
    setHeldList(held.current);
  }, []);

  /** The save line comes from what is left: a failed edit means "Not saved", whatever else was saved since. */
  const refresh = useCallback((savedAt?: string): void => {
    if (held.current.some((h) => h.kind === 'failed')) setStatus({ kind: 'failed' });
    else if (savedAt !== undefined && held.current.length === 0) setStatus({ kind: 'saved', at: savedAt });
    else if (pending.current > 0) setStatus({ kind: 'saving' });
    else setStatus(null);
  }, []);

  const keepCache = useCallback(
    (draft: DraftView): void => {
      qc.setQueryData(ADMIN_DRAFT_KEY(typeId), { typeId, draft });
    },
    [qc, typeId],
  );

  /** Take the server's draft as it is, keeping the unsaved edits (they are replayed onto it). */
  const take = useCallback(
    (draft: DraftView): boolean => {
      // An older read that arrives after a newer save must never be put back on screen.
      if (draft.revision < rev.current) return false;
      keepCache(draft);
      setShown({ rev: draft.revision, revs: draft.entityRevs });
      local.current = draft.definition;
      confirmed.current = draft.definition;
      rev.current = draft.revision;
      setDefinition(draft.definition);
      setRevisionState(draft.revision);
      setEntityRevs(draft.entityRevs);
      entityRevsRef.current = draft.entityRevs;
      return true;
    },
    [keepCache],
  );

  /** Replace everything with the server's draft (discard): the unsaved edits belonged to the old one. */
  const adopt = useCallback(
    (draft: DraftView): void => {
      take(draft);
      commit([]);
      setResets({ all: moment(), of: {} });
      refresh();
    },
    [take, commit, refresh],
  );

  const takeNew = useCallback(
    async (draft: DraftView, own: readonly string[] = []): Promise<void> => {
      const quiet = pending.current === 0;
      // An edit on its way stays on screen: its answer comes first, and is newer than this draft when it was made after it.
      while (pending.current > 0) await chain.current;
      if (!take(draft)) return;
      for (const key of own) ownRev.current[key] = Math.max(ownRev.current[key] ?? 0, draft.entityRevs[key]?.rev ?? 0);
      if (quiet) refresh();
    },
    [take, refresh],
  );

  const isMine = useCallback((by: string): boolean => self === undefined || by === self, [self]);

  const movedBy = useCallback(
    async (since: number, now = since + 1): Promise<Moved> => {
      while (pending.current > 0) await chain.current; // the person's own edit may be what moved it
      const here = rev.current >= now;
      let revs = entityRevsRef.current;
      try {
        if (!here) revs = (await adminService.getDraft(typeId)).draft?.entityRevs ?? {};
      } catch {
        return { by: 'unknown', here };
      }
      const newer = Object.values(revs).filter((r) => r.rev > since);
      // A publish moves the draft and changes no item.
      return { by: newer.length === 0 ? 'unknown' : newer.every((r) => isMine(r.by)) ? 'me' : 'other', here };
    },
    [typeId, isMine],
  );

  /**
   * Did the server keep this edit although its reply never came? Yes when the item is newer than the person saw (and
   * newer than this editor's own saves) and already holds what the edit says. That write was theirs, so it is not
   * a conflict for the next edit of the item.
   */
  const savedAlready = useCallback(
    (h: Held, definition: Definition, revs: DraftView['entityRevs']): boolean => {
      const key = entityKeyOf(h.edit);
      const cur = revs[key];
      if (!cur || cur.rev <= Math.max(h.base, ownRev.current[key] ?? 0) || !isMine(cur.by)) return false;
      const again = applyEdit(definition, h.edit);
      const done = (again.ok && JSON.stringify(again.definition) === JSON.stringify(definition)) || (!again.ok && again.code === 'DUPLICATE' && h.edit.op === 'add') || (!again.ok && again.code === 'NOT_FOUND' && h.edit.op === 'remove');
      if (done) ownRev.current[key] = cur.rev;
      return done;
    },
    [isMine],
  );

  const saved = useCallback(
    (draft: DraftView, lint: AdminLintResponse, entity: string, sentBase: number): void => {
      rev.current = draft.revision;
      confirmed.current = draft.definition;
      pending.current -= 1;
      if (pending.current === 0) {
        local.current = draft.definition;
        setDefinition(draft.definition);
      }
      setRevisionState(draft.revision);
      setEntityRevs(draft.entityRevs);
      entityRevsRef.current = draft.entityRevs;
      setServerLint(lint);
      keepCache(draft);
      const written = draft.entityRevs[entity];
      if (written) ownRev.current[entity] = written.rev;
      if (pending.current === 0) setShown({ rev: draft.revision, revs: draft.entityRevs });
      else if (written) setShown((now) => ({ rev: now.rev, revs: { ...now.revs, [entity]: written } }));
      refresh(clock());
      const others = Object.entries(draft.entityRevs).filter(([k, r]) => k !== entity && r.rev > sentBase && r.by !== (self ?? draft.updatedBy));
      if (others.length > 0) {
        const who = [...new Set(others.map(([, r]) => r.by))].join(' and ');
        setNoticeRaw({ who, n: others.length });
      }
    },
    [self, keepCache, refresh],
  );

  const core = useCallback(
    (): DraftCore => ({
      ...{ typeId, self, rev, local, confirmed, revs: entityRevsRef, held, pending, chain, ownRev, retrying, answers },
      ...{ commit, refresh, take, saved, savedAlready, setDefinition, setStatus, setProblem, setNotice: setNoticeRaw },
      replaceWords: (item, pressed) => setResets((r) => ({ ...r, of: { ...r.of, [item]: pressed } })),
    }),
    [typeId, self, commit, refresh, take, saved, savedAlready],
  );

  const send = useCallback(
    (edit: DefinitionEdit, opts: { replay?: boolean; seq?: number; seen?: number; again?: boolean } = {}): Promise<boolean> => {
      const replay = opts.replay === true;
      const next = applyEdit(local.current, edit);
      if (!next.ok) {
        if (replay) {
          const key = entityKeyOf(edit);
          const base = opts.seen ?? rev.current;
          const news = opts.again === true && (entityRevsRef.current[key]?.rev ?? 0) > Math.max(base, ownRev.current[key] ?? 0);
          const message = `That change to ${describeEntityKey(key)} no longer applies: ${next.message}`;
          commit([...held.current, { seq: opts.seq ?? ++seqCounter.current, edit, base, kind: 'conflict', message, currentRevision: rev.current, theirsShown: false, again: news, gone: opts.again === true && isGone(edit, next.code) }]);
          refresh();
        } else {
          setProblem(`Not saved. ${next.message}`);
        }
        return Promise.resolve(false);
      }
      setProblem(null);
      if (!replay && held.current.some((h) => h.kind === 'conflict' && entityKeyOf(h.edit) === entityKeyOf(edit))) {
        // A change to an item whose conflict waits joins it: all wait for the one answer, and nothing is sent over theirs.
        const joined = joinWaiting(held.current, edit, () => ++seqCounter.current);
        if (typeof joined === 'string') {
          setProblem(joined);
          return Promise.resolve(false);
        }
        commit(joined);
        local.current = next.definition;
        setDefinition(next.definition);
        setLastEdited(next.entity);
        refresh();
        return Promise.resolve(true);
      }
      local.current = next.definition;
      setDefinition(next.definition);
      setLastEdited(next.entity);
      setStatus(held.current.some((h) => h.kind === 'failed') ? { kind: 'failed' } : { kind: 'saving' });
      pending.current += 1;
      const seq = opts.seq ?? ++seqCounter.current;
      const from = override.current ?? screen.current;
      const seen = opts.seen ?? from.revs[entityKeyOf(edit)]?.rev ?? from.rev;
      const run = chain.current.then(() => postEdit(core(), edit, seq, seen, opts.again));
      chain.current = run;
      return run;
    },
    [core, commit, refresh],
  );

  const first = heldList.find((h) => h.kind === 'conflict');
  const groupOf = (h: Held | undefined): Held[] => (h ? heldList.filter((x) => x.kind === 'conflict' && entityKeyOf(x.edit) === entityKeyOf(h.edit)) : []);

  const typing = useMemo<TypingApi>(
    () => ({
      snapshot: () => screen.current,
      withSeen: (version, run) => {
        override.current = version;
        try {
          return run();
        } finally {
          override.current = null;
        }
      },
      keep: (id, on) => {
        if (on === keptIds.current.has(id)) return;
        if (on) keptIds.current.add(id);
        else keptIds.current.delete(id);
        setKept(keptIds.current.size);
      },
      resets: resets.all,
      resetsOf: (item) => Math.max(resets.all, resets.of[item] ?? 0),
    }),
    [resets],
  );

  const conflict: EditConflict | null = first
    ? { entity: entityKeyOf(first.edit), message: first.message ?? '', currentRevision: first.currentRevision, mine: first.edit, also: groupOf(first).slice(1).map((h) => h.edit), theirsShown: first.theirsShown === true, again: first.again === true, gone: first.gone === true }
    : null;

  return {
    definition,
    revision,
    entityRevs,
    status,
    serverLint,
    conflict,
    notice: noticeWords(noticeRaw, kept > 0),
    typing,
    problem,
    lastEdited,
    send,
    retry: () => void answering(core(), retryFailed(core(), send)),
    seeTheirs: () => seeTheirs(core()),
    reapplyMine: () => answering(core(), reapplyMine(core(), send)),
    itemsHeld: [...new Set(heldList.map((h) => entityKeyOf(h.edit)))],
    conflictsWaiting: new Set(heldList.filter((h) => h.kind === 'conflict').map((h) => entityKeyOf(h.edit))).size,
    dismissConflict: () => dismissConflict(core()),
    keepTheirs: () => keepTheirs(core()),
    dismissNotice: () => setNoticeRaw(null),
    adopt,
    takeNew,
    movedBy,
    setLintFromServer: setServerLint,
    settled: () => settled(core()),
  };
}
