/** Sends one typed edit and says what became of it: kept, waiting on a conflict, not sent yet ("Try again"), or refused. */
import { entityKeyOf, type DefinitionEdit } from '@intake/shared/definitions/edits';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { idOf, type DraftCore } from './draftEditor.ts';
import { putOn } from './draftStart.ts';
import { mergeEdits } from './mergeEdits.ts';
import { joinWaiting, type Held } from './waiting.ts';

/** The server names who changed the item; when that is the person themselves, say "You". */
const inYourWords = (message: string, self: string | undefined): string =>
  self !== undefined && message.startsWith(`${self} changed`)
    ? message.replace(`${self} changed`, 'You changed').replace('while you were editing it', 'in another window or an earlier save')
    : message;

export interface Post {
  edit: DefinitionEdit;
  seq: number;
  /** What the person saw of the item. */
  seen: number;
  /** Told the server's reason when it refuses the edit for good. */
  refuse: (reason: string) => void;
  /** It waited before, and is sent again. */
  replay: boolean;
  /** By "Reapply mine". */
  again: boolean;
  /** The draft it was made on (`Origin.n`). */
  madeOn: number;
}

export async function postEdit(core: DraftCore, { edit: first, seq: firstSeq, seen: seenAtStart, refuse, replay, again, madeOn }: Post): Promise<boolean> {
  const { typeId, self, origin, take, held, pending, local, confirmed, ownRev, commit, refresh, saved, savedAlready, setDefinition } = core;
  let edit = first;
  let seq = firstSeq;
  let seen = seenAtStart;
  // An earlier failed edit of the same item is replaced by this newer one, folded together so nothing is lost.
  const key = entityKeyOf(edit);
  const waits = again ? undefined : held.current.find((h) => h.kind === 'conflict' && entityKeyOf(h.edit) === key);
  if (waits) {
    // An edit before it was refused while this one stood in line (or was to be tried again): it joins that one, and is not sent over what the person is told only now.
    const joined = joinWaiting(held.current, edit, () => seq);
    pending.current -= 1;
    local.current = confirmed.current;
    setDefinition(confirmed.current);
    if (typeof joined !== 'string') commit(joined);
    else if (replay) commit([...held.current, { ...waits, seq, edit }]); // it waited before, so it waits on
    else refuse(joined);
    refresh();
    return false;
  }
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
  const sentBase = Math.max(seen, ownRev.current[key] ?? 0);
  const fail = (kind: 'failed' | 'conflict', extra: Partial<Held>): false => {
    pending.current -= 1;
    local.current = confirmed.current;
    setDefinition(confirmed.current);
    commit([...held.current, { seq, edit, base: seen, kind, ...extra }]);
    refresh();
    return false;
  };
  if (blocked) return fail('failed', {});
  /** It waits on the draft that was taken instead of the one it was made on. */
  const waitOnNew = (): false => {
    seen = origin.current.rev;
    core.setNotice(null); // what waits says it
    return fail('conflict', putOn(origin.current, confirmed.current, [{ seq, edit, base: seen, kind: 'conflict' }], self)[0]!);
  };
  if (madeOn !== origin.current.n) return waitOnNew();
  try {
    const res = await adminService.edit(typeId, { baseRevision: sentBase, ...idOf(origin.current), edit });
    saved(res.draft, res.lint, res.entity, sentBase);
    return true;
  } catch (error) {
    const f = toApiFailure(error);
    if (f.status === 409 && f.error?.entity === 'draft') {
      origin.current = { ...origin.current, unread: true };
      const fresh = await adminService.getDraft(typeId).then((r) => r.draft, () => null);
      if (fresh && take(fresh)) return waitOnNew();
      return fail('conflict', { message: f.message.replace(/ Your change was not saved\..*$/, ''), currentRevision: f.error.currentVersion, theirsShown: false, news: 'unread' });
    }
    // Several people saved at the same moment and the server gave up: nobody changed this item, so it can simply be sent again.
    if (f.status === 409 && f.error?.entity === 'definition') return fail('failed', {});
    if (f.status === 409 && f.error?.entity !== undefined) {
      return fail('conflict', { message: inYourWords(f.message, self), currentRevision: f.error.currentVersion, theirsShown: false, again });
    }
    if (f.status !== undefined && f.status < 500 && f.status !== 429 && f.status !== 408 && f.status !== 401) {
      // The server refused it as it is. What waited before (or was folded in) goes on waiting, with the reason; a new edit goes back to where it was made.
      if (replay || same.length > 0) return fail('conflict', { message: f.message, currentRevision: sentBase, theirsShown: true, news: 'refused' });
      fail('failed', {});
      commit(held.current.filter((h) => !(h.seq === seq && h.edit === edit)));
      refuse(f.message);
      refresh();
      return false;
    }
    return fail('failed', {});
  }
}
