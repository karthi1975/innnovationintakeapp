/** Sends one typed edit and says what became of it: kept, waiting on a conflict, not sent yet ("Try again"), or refused. */
import { entityKeyOf, type DefinitionEdit } from '@intake/shared/definitions/edits';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import type { DraftCore } from './draftEditor.ts';
import { mergeEdits } from './mergeEdits.ts';
import type { Held } from './waiting.ts';

/** The server names who changed the item; when that is the person themselves, say "You". */
const inYourWords = (message: string, self: string | undefined): string =>
  self !== undefined && message.startsWith(`${self} changed`)
    ? message.replace(`${self} changed`, 'You changed').replace('while you were editing it', 'in another window or an earlier save')
    : message;

export async function postEdit(core: DraftCore, first: DefinitionEdit, firstSeq: number, seenAtStart: number, again = false): Promise<boolean> {
  const { typeId, self, held, pending, local, confirmed, ownRev, commit, refresh, saved, savedAlready, setDefinition, setProblem } = core;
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
  try {
    const res = await adminService.edit(typeId, { baseRevision: sentBase, edit });
    saved(res.draft, res.lint, res.entity, sentBase);
    return true;
  } catch (error) {
    const f = toApiFailure(error);
    // Several people saved at the same moment and the server gave up: nobody changed this item, so it can simply be sent again.
    if (f.status === 409 && f.error?.entity === 'definition') return fail('failed', {});
    if (f.status === 409 && f.error?.entity !== undefined) {
      return fail('conflict', { message: inYourWords(f.message, self), currentRevision: f.error.currentVersion, theirsShown: false, again });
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
}
