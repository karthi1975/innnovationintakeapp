/**
 * useDraftEditor: the editor's one door to the draft. Every change is ONE typed edit with the `baseRevision` the
 * last answer gave. The editor's own copy of the definition is updated at once with the shared `applyEdit` (so the
 * preview follows while the save is on its way); edits are sent one after the other because each needs the
 * revision the one before returned. When the server says the same item was changed by someone else (409), the
 * change is taken back, and the person chooses: see theirs, or reapply mine. Edits by others to other items are
 * merged in silently, with one polite notice.
 */
import type { AdminLintResponse, DraftView } from '@intake/shared/api/admin';
import { applyEdit, describeEntityKey, entityKeyOf, ID_FIELD, type DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ADMIN_DRAFT_KEY } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import type { SaveStatus } from '../layout/index.ts';
import type { ScreenVersion, TypingApi } from './typing.ts';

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
  /** How many conflicts wait for a choice, the one shown included. */
  conflictsWaiting: number;
  /** One polite line about changes made by someone else that are now in view. */
  notice: string | null;
  /** For the text boxes: what they started from, and that typed words are being kept (see `typing.ts`). */
  typing: TypingApi;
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

/** The server names who changed the item; when that is the person themselves, say "You". */
const inYourWords = (message: string, self: string | undefined): string =>
  self !== undefined && message.startsWith(`${self} changed`) ? message.replace(`${self} changed`, 'You changed').replace('while you were editing it', 'in another window or an earlier save') : message;

const clock = (): string => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * An edit the server has not kept. `failed`: it could not be reached, so "Try again" replays it. `conflict`: someone
 * else changed the item, or it no longer applies; it waits for the person to choose. Kept in the order the edits
 * were made, until it is saved, replaced by a newer edit of the same item, or the person lets it go.
 */
interface Held {
  seq: number;
  edit: DefinitionEdit;
  /** What the person saw of this item when making the edit: a newer change by someone else is a conflict. */
  base: number;
  kind: 'failed' | 'conflict';
  message?: string;
  currentRevision?: number | undefined;
  theirsShown?: boolean;
}

type Loose = Record<string, unknown>;

/** One edit that does what `older` then `newer` do to the same item, or null when they cannot be folded together. */
function mergeEdits(older: DefinitionEdit, newer: DefinitionEdit): DefinitionEdit | null {
  if (newer.op !== 'update') return null;
  const drop = (o: Loose, keys: readonly string[] | undefined): Loose => {
    const copy = { ...o };
    for (const k of keys ?? []) delete copy[k];
    return copy;
  };
  if (older.op === 'update' && older.collection === newer.collection && older.id === newer.id) {
    const set = drop({ ...(older.set as Loose | undefined), ...(newer.set as Loose | undefined) }, newer.clear);
    const clear = [...new Set([...(older.clear ?? []).filter((k) => !(k in ((newer.set as Loose | undefined) ?? {}))), ...(newer.clear ?? [])])];
    return { ...newer, set, ...(clear.length > 0 ? { clear } : { clear: undefined }) } as DefinitionEdit;
  }
  if (older.op === 'add' && older.collection === newer.collection && String((older.item as unknown as Loose)[ID_FIELD[older.collection]]) === newer.id) {
    const item = drop({ ...(older.item as unknown as Loose), ...(newer.set as Loose | undefined) }, newer.clear);
    return { ...older, item } as unknown as DefinitionEdit;
  }
  return null;
}

export function useDraftEditor(typeId: string, initial: DraftView, self: string | undefined): DraftEditor {
  const [definition, setDefinition] = useState<Definition>(initial.definition);
  const [revision, setRevisionState] = useState(initial.revision);
  const [entityRevs, setEntityRevs] = useState(initial.entityRevs);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const [serverLint, setServerLint] = useState<AdminLintResponse | null>(null);
  const [heldList, setHeldList] = useState<Held[]>([]);
  const [noticeRaw, setNoticeRaw] = useState<string | { who: string; n: number } | null>(null);
  const [kept, setKept] = useState(0);
  const [resets, setResets] = useState(0);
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
    (draft: DraftView): void => {
      // An older read that arrives after a newer save must never be put back on screen.
      if (draft.revision < rev.current) return;
      keepCache(draft);
      setShown({ rev: draft.revision, revs: draft.entityRevs });
      local.current = draft.definition;
      confirmed.current = draft.definition;
      rev.current = draft.revision;
      setDefinition(draft.definition);
      setRevisionState(draft.revision);
      setEntityRevs(draft.entityRevs);
      entityRevsRef.current = draft.entityRevs;
    },
    [keepCache],
  );

  /** Replace everything with the server's draft (publish, discard, reload): the unsaved edits belonged to the old one. */
  const adopt = useCallback(
    (draft: DraftView): void => {
      take(draft);
      commit([]);
      setResets((r) => r + 1);
      refresh();
    },
    [take, commit, refresh],
  );

  const isMine = useCallback((by: string): boolean => self === undefined || by === self, [self]);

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

  const post = useCallback(
    async (first: DefinitionEdit, firstSeq: number, seenAtStart: number, forcedBase?: number): Promise<boolean> => {
      let edit = first;
      let seq = firstSeq;
      let seen = seenAtStart;
      // An earlier failed edit of the same item is replaced by this newer one, folded together so nothing is lost.
      const key = entityKeyOf(edit);
      const olderFailed = () => held.current.filter((h) => h.kind === 'failed' && h.seq < firstSeq && entityKeyOf(h.edit) === key);
      if (olderFailed().length > 0) {
        // A failed edit of this item may have been saved after all (its reply was lost): ask before folding.
        try {
          const fresh = (await adminService.getDraft(typeId)).draft;
          if (fresh) commit(held.current.filter((h) => !(olderFailed().includes(h) && savedAlready(h, fresh.definition, fresh.entityRevs))));
        } catch {
          // Cannot ask: fold as it is.
        }
      }
      const same = olderFailed();
      let blocked = false;
      if (same.length > 0) {
        let acc: DefinitionEdit | null = same[0]!.edit;
        for (const h of same.slice(1)) acc = acc ? mergeEdits(acc, h.edit) : null;
        acc = acc ? mergeEdits(acc, edit) : null;
        if (acc) {
          edit = acc;
          seq = same[0]!.seq;
          // Folded into an older edit: it keeps what the person saw then.
          seen = Math.min(seen, ...same.map((h) => h.base));
          commit(held.current.filter((h) => !same.includes(h)));
        } else {
          blocked = true;
        }
      }
      // One rule: an edit is judged against its item as the person saw it, or as this editor last saved it, whichever
      // is newer. A change by anyone else after that is a conflict the server reports.
      const sentBase = forcedBase ?? Math.max(seen, ownRev.current[key] ?? 0);
      const fail = (kind: 'failed' | 'conflict', extra: Partial<Held>): false => {
        pending.current -= 1;
        local.current = confirmed.current;
        setDefinition(confirmed.current);
        commit([...held.current, { seq, edit, base: seen, kind, ...extra }]);
        refresh();
        return false;
      };
      if (blocked) return fail('failed', {});
      try {
        const res = await adminService.edit(typeId, { baseRevision: sentBase, edit });
        rev.current = res.draft.revision;
        confirmed.current = res.draft.definition;
        pending.current -= 1;
        if (pending.current === 0) {
          local.current = res.draft.definition;
          setDefinition(res.draft.definition);
        }
        setRevisionState(res.draft.revision);
        setEntityRevs(res.draft.entityRevs);
        entityRevsRef.current = res.draft.entityRevs;
        setServerLint(res.lint);
        keepCache(res.draft);
        const written = res.draft.entityRevs[res.entity];
        if (written) ownRev.current[res.entity] = written.rev;
        if (pending.current === 0) setShown({ rev: res.draft.revision, revs: res.draft.entityRevs });
        else if (written) setShown((now) => ({ rev: now.rev, revs: { ...now.revs, [res.entity]: written } }));
        refresh(clock());
        const others = Object.entries(res.draft.entityRevs).filter(([k, r]) => k !== res.entity && r.rev > sentBase && r.by !== (self ?? res.draft.updatedBy));
        if (others.length > 0) {
          const who = [...new Set(others.map(([, r]) => r.by))].join(' and ');
          setNoticeRaw({ who, n: others.length });
        }
        return true;
      } catch (error) {
        const f = toApiFailure(error);
        if (f.status === 409 && f.error?.entity !== undefined) {
          return fail('conflict', { message: inYourWords(f.message, self), currentRevision: f.error.currentVersion, theirsShown: false });
        }
        if (f.status !== undefined && f.status < 500 && f.status !== 429 && f.status !== 408 && f.status !== 401) {
          fail('failed', {});
          // The server refused it: it will never be accepted as it is, so it is told, not kept for a retry.
          commit(held.current.filter((h) => !(h.seq === seq && h.edit === edit)));
          setProblem(`Not saved. ${f.message}`);
          refresh();
          return false;
        }
        return fail('failed', {});
      }
    },
    [typeId, self, keepCache, commit, refresh, savedAlready],
  );

  const send = useCallback(
    (edit: DefinitionEdit, opts: { replay?: boolean; seq?: number; seen?: number; base?: number } = {}): Promise<boolean> => {
      const replay = opts.replay === true;
      const next = applyEdit(local.current, edit);
      if (!next.ok) {
        if (replay) {
          commit([...held.current, { seq: opts.seq ?? ++seqCounter.current, edit, base: opts.seen ?? rev.current, kind: 'conflict', message: `That change to ${describeEntityKey(entityKeyOf(edit))} no longer applies: ${next.message}`, theirsShown: false }]);
          refresh();
        } else {
          setProblem(`Not saved. ${next.message}`);
        }
        return Promise.resolve(false);
      }
      setProblem(null);
      if (!replay) commit(held.current.filter((h) => !(h.kind === 'conflict' && entityKeyOf(h.edit) === entityKeyOf(edit))));
      local.current = next.definition;
      setDefinition(next.definition);
      setLastEdited(next.entity);
      setStatus(held.current.some((h) => h.kind === 'failed') ? { kind: 'failed' } : { kind: 'saving' });
      pending.current += 1;
      const seq = opts.seq ?? ++seqCounter.current;
      const from = override.current ?? screen.current;
      const seen = opts.seen ?? from.revs[entityKeyOf(edit)]?.rev ?? from.rev;
      const run = chain.current.then(() => post(edit, seq, seen, opts.base));
      chain.current = run;
      return run;
    },
    [post, commit, refresh],
  );

  /** Read the newest draft, unless saves are on their way (then the copy in hand is the newest we know). */
  const freshen = useCallback(async (): Promise<void> => {
    await chain.current;
    const res = await adminService.getDraft(typeId);
    if (res.draft && pending.current === 0) take(res.draft);
  }, [typeId, take]);

  const retry = useCallback(async (): Promise<void> => {
    if (retrying.current) return;
    const order = held.current.filter((h) => h.kind === 'failed').map((h) => h.seq);
    if (order.length === 0) return;
    retrying.current = true;
    try {
      // The failed edits stay in the list while the newest draft is read, so a newer edit of the same item made
      // meanwhile still folds them in.
      setStatus({ kind: 'saving' });
      try {
        await freshen();
      } catch {
        refresh(); // Still cannot reach it: nothing changed.
        return;
      }
      let sentAny = false;
      for (const seq of order) {
        await chain.current; // edits already on their way may fold this one in first
        const h = held.current.find((x) => x.seq === seq && x.kind === 'failed');
        if (!h) continue; // saved, folded into a newer edit, or discarded since
        const key = entityKeyOf(h.edit);
        const rest = held.current.filter((x) => x !== h);
        if (savedAlready(h, confirmed.current, entityRevsRef.current)) {
          commit(rest);
          continue;
        }
        const again = applyEdit(confirmed.current, h.edit);
        const done = !again.ok && again.code === 'NOT_FOUND' && h.edit.op === 'remove';
        if (done && h.edit.op === 'remove') {
          commit(rest);
          setNoticeRaw(`${describeEntityKey(key)} was already removed.`);
          continue;
        }
        commit(rest);
        sentAny = true;
        await send(h.edit, { replay: true, seq: h.seq, seen: h.base });
      }
      // Always: the last held edit may have been kept already, after the save line was set for the one before it.
      refresh(sentAny ? clock() : undefined);
    } finally {
      retrying.current = false;
    }
  }, [commit, freshen, send, refresh, savedAlready]);

  const first = heldList.find((h) => h.kind === 'conflict');

  const seeTheirs = useCallback(async (): Promise<void> => {
    const target = held.current.find((h) => h.kind === 'conflict');
    if (!target) return;
    // Our own saves still on their way move the revision. Read the draft after them, or the read is thrown away
    // (`take` is skipped while saves are pending) and mine goes out against an old revision and conflicts again.
    await chain.current.catch(() => false);
    if (!held.current.includes(target)) return;
    let res;
    try {
      res = await adminService.getDraft(typeId);
    } catch {
      setProblem('We could not read their version just now. Your change is still waiting: try again.');
      return;
    }
    if (res.draft) take(res.draft);
    setResets((r) => r + 1);
    // A new edit of an item folds its failed ones in, and clears its conflict: the two never wait together.
    commit(held.current.map((h) => (h === target ? { ...h, theirsShown: true } : h)));
    refresh();
  }, [typeId, take, commit, refresh]);

  const reapplyMine = useCallback(async (): Promise<void> => {
    const target = held.current.find((h) => h.kind === 'conflict');
    if (!target) return;
    // Our own saves still on their way move the revision. Read the draft after them, or the read is thrown away
    // (`take` is skipped while saves are pending) and mine goes out against an old revision and conflicts again.
    await chain.current.catch(() => false);
    if (!held.current.includes(target)) return;
    let res;
    try {
      res = await adminService.getDraft(typeId);
    } catch {
      setProblem('We could not read the latest draft just now, so your change was not sent. It is still waiting: try again.');
      return;
    }
    if (res.draft && pending.current === 0) take(res.draft);
    commit(held.current.filter((h) => h !== target));
    await send(target.edit, { replay: true, seq: target.seq, seen: rev.current, base: rev.current });
  }, [typeId, take, commit, send]);

  const dismissConflict = useCallback((): void => {
    const target = held.current.find((h) => h.kind === 'conflict');
    if (target) commit(held.current.filter((h) => h !== target));
    setResets((r) => r + 1); // "Keep theirs": the boxes show theirs
    refresh();
  }, [commit, refresh]);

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
      resets,
    }),
    [resets],
  );

  // The notice says what is true: another person's change is in, unless a box you are typing in keeps your words.
  const notice =
    typeof noticeRaw === 'string' || noticeRaw === null
      ? noticeRaw
      : `${noticeRaw.who} also changed ${noticeRaw.n === 1 ? 'another item' : `${noticeRaw.n} other items`} while you were working. ${
          kept > 0 ? 'In the box you are typing in, your words are kept until you leave it.' : `${noticeRaw.n === 1 ? 'It is' : 'They are'} included now.`
        }`;

  const conflict: EditConflict | null = first
    ? { entity: entityKeyOf(first.edit), message: first.message ?? '', currentRevision: first.currentRevision, mine: first.edit, theirsShown: first.theirsShown === true }
    : null;

  return {
    definition,
    revision,
    entityRevs,
    status,
    serverLint,
    conflict,
    notice,
    typing,
    problem,
    lastEdited,
    send,
    retry: () => void retry(),
    seeTheirs,
    reapplyMine,
    conflictsWaiting: heldList.filter((h) => h.kind === 'conflict').length,
    dismissConflict,
    dismissNotice: () => setNoticeRaw(null),
    adopt,
    setLintFromServer: setServerLint,
  };
}

export { describeEntityKey };
