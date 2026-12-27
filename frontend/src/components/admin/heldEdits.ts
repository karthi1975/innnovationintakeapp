/** What the person answers about the edits that were not kept: try them again, see theirs, reapply mine, keep theirs. */
import { applyEdit, describeEntityKey, entityKeyOf } from '@intake/shared/definitions/edits';
import { adminService } from '../../services/adminService.ts';
import { clock, type DraftCore, type EditConflict, type SendAgain } from './draftEditor.ts';
import { moment } from './typing.ts';
import { goneFrom } from './draftStart.ts';
import type { Held } from './waiting.ts';

/** Read the newest draft, unless saves are on their way (then the copy in hand is the newest we know). */
async function freshen(core: DraftCore): Promise<void> {
  const { typeId, pending, chain, take } = core;
  await chain.current;
  const res = await adminService.getDraft(typeId);
  if (res.draft && pending.current === 0) take(res.draft);
}

/** An edit of the item that stands in line was made after the ones that wait: it goes first, or joins them, so that no older words end up over newer ones. */
async function inTurn({ onWay, chain }: DraftCore, item: string): Promise<void> {
  while (onWay.has(item)) await chain.current.catch(() => false);
}

/** Marks a retry or a reapply as at work until it is done, for `settled`. */
export function answering<T>({ answers }: DraftCore, work: Promise<T>): Promise<T> {
  answers.current.add(work);
  return work.finally(() => answers.current.delete(work));
}

/** Waits until every save has been answered, kept or not. */
export async function settled({ pending, chain, answers }: DraftCore): Promise<void> {
  while (pending.current > 0 || answers.current.size > 0) await Promise.allSettled([chain.current, ...answers.current]);
}

/** What was on screen when a button was pressed: which draft (`Origin.n`), and the conflict in the bar. News that is known but not drawn yet was not told. */
export interface Pressed {
  n: number;
  conflict: EditConflict | null;
}

export async function retryFailed(core: DraftCore, send: SendAgain, { n }: Pressed): Promise<void> {
  const { origin, confirmed, revs, held, chain, retrying, commit, refresh, savedAlready, setStatus, setNotice } = core;
  if (retrying.current) return;
  const order = held.current.filter((h) => h.kind === 'failed').map((h) => h.seq);
  if (order.length === 0) return;
  retrying.current = true;
  try {
    // The failed edits stay in the list while the newest draft is read, so a newer edit of the same item made
    // meanwhile still folds them in.
    setStatus({ kind: 'saving' });
    try {
      await freshen(core);
    } catch {
      refresh(); // Still cannot reach it: nothing changed.
      return;
    }
    // The draft began anew: the person is told first, and the next press sends.
    if (origin.current.n !== n) return refresh();
    let sentAny = false;
    for (const seq of order) {
      await chain.current; // edits already on their way may fold this one in first
      if (origin.current.n !== n) break;
      const waiting = held.current.find((x) => x.seq === seq && x.kind === 'failed');
      if (waiting) await inTurn(core, entityKeyOf(waiting.edit));
      if (origin.current.n !== n) break;
      const h = held.current.find((x) => x.seq === seq && x.kind === 'failed');
      if (!h) continue; // saved, folded into a newer edit, or discarded since
      const key = entityKeyOf(h.edit);
      const rest = held.current.filter((x) => x !== h);
      if (savedAlready(h, confirmed.current, revs.current)) {
        commit(rest);
        continue;
      }
      const again = applyEdit(confirmed.current, h.edit);
      const done = !again.ok && again.code === 'NOT_FOUND' && h.edit.op === 'remove';
      if (done && h.edit.op === 'remove') {
        commit(rest);
        setNotice(`${describeEntityKey(key)} was already removed.`);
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
}

const waitsOn =
  (key: string) =>
  (h: Held): boolean =>
    h.kind === 'conflict' && entityKeyOf(h.edit) === key;

/** How often "See theirs" reads when saves of our own keep making the read too old. */
const MOST_READS = 3;

export async function seeTheirs(core: DraftCore): Promise<boolean> {
  const { typeId, rev, held, pending, chain, local, commit, refresh, take, setProblem, replaceWords } = core;
  const target = held.current.find((h) => h.kind === 'conflict');
  if (!target) return false;
  const key = entityKeyOf(target.edit);
  const pressed = moment(); // words typed from here on stay
  const unread = (): false => {
    setProblem('We could not read their version just now. Your change is still waiting: try again.');
    return false;
  };
  let res;
  for (let reads = 1; ; reads += 1) {
    // Our own saves still on their way move the revision, so theirs is read after them.
    await chain.current.catch(() => false);
    if (!held.current.some(waitsOn(key))) return false; // a change made meanwhile may have joined it
    const before = rev.current;
    try {
      res = await adminService.getDraft(typeId);
    } catch {
      return unread();
    }
    if (!res.draft || take(res.draft)) break;
    // Too old to show, and only what is on screen counts as told. A save of ours made meanwhile is a reason to read again, a few times;
    // without one the server itself went back (its data was loaded again), and reading again would not help.
    const ours = rev.current !== before || pending.current > 0;
    if (!ours || reads === MOST_READS) return unread();
  }
  const told = res.draft?.revision ?? rev.current;
  setProblem(null); // an earlier try may have failed
  replaceWords(key, pressed);
  // A new edit of an item folds its failed ones in, and clears its conflict: the two never wait together.
  commit(held.current.map((h) => (waitsOn(key)(h) ? { ...h, theirsShown: true, currentRevision: told, gone: goneFrom(local.current, h) } : h)));
  refresh();
  return true;
}

/**
 * Sends the waiting changes of the first conflict's item, in the order they were made. They go over what the person was told about (the refusal, or
 * "See theirs"), not over whatever is newest: when someone changed that item again since, the server refuses, and the change waits again with the news.
 */
export async function reapplyMine(core: DraftCore, send: SendAgain, { n, conflict }: Pressed): Promise<void> {
  const { typeId, origin, held, pending, chain, local, commit, refresh, take, setProblem, setNotice } = core;
  const key = conflict?.entity ?? '';
  const target = held.current.find(waitsOn(key));
  if (!conflict || !target) return;
  // What the bar told when this was pressed (it shows the first of them) was told for all of them. The saves of the first ones count as this editor's own (`ownRev`).
  const told = conflict.currentRevision ?? target.base;
  // Our own saves still on their way move the draft. Read it after them, so mine is put on top of the newest one.
  await chain.current.catch(() => false);
  await inTurn(core, key);
  if (!held.current.some(waitsOn(key))) return;
  let res;
  try {
    res = await adminService.getDraft(typeId);
  } catch {
    setProblem('We could not read the latest draft just now, so your change was not sent. It is still waiting: try again.');
    return;
  }
  if (res.draft && pending.current === 0) take(res.draft);
  if (origin.current.n !== n) return refresh(); // The draft began anew: the person is told first, and the next press sends.
  setProblem(null);
  const group = held.current.filter(waitsOn(key));
  for (const entry of group) {
    await inTurn(core, key);
    if (!held.current.includes(entry)) return;
    commit(held.current.filter((h) => h !== entry));
    const now = entry.edit.op === 'remove' ? applyEdit(local.current, entry.edit) : null;
    if (now && !now.ok && now.code === 'NOT_FOUND') {
      setNotice(`${describeEntityKey(key)} was already removed.`);
      refresh();
      continue;
    }
    if (!(await send(entry.edit, { replay: true, seq: entry.seq, seen: told, again: true }))) return; // the rest keep waiting
  }
}

/** Gives up at once every change that waits on the item of the first conflict. */
export function dismissConflict(core: DraftCore): void {
  const { held, pending, local, confirmed, commit, refresh, replaceWords, setDefinition } = core;
  const target = held.current.find((h) => h.kind === 'conflict');
  if (!target) return;
  const key = entityKeyOf(target.edit);
  commit(held.current.filter((h) => !waitsOn(key)(h)));
  if (pending.current === 0) {
    // A change that joined the waiting ones was on screen already.
    local.current = confirmed.current;
    setDefinition(confirmed.current);
  }
  replaceWords(key, moment());
  refresh();
}

/** "Keep theirs": theirs is read first when it is not on screen yet. Only what waited when it was pressed is given up; a change made since still waits. */
export async function keepTheirs(core: DraftCore): Promise<void> {
  const { held, commit, refresh } = core;
  const target = held.current.find((h) => h.kind === 'conflict');
  if (!target) return;
  if (target.theirsShown === true) return dismissConflict(core);
  const mark = (givenUp: boolean): void => commit(held.current.map((h) => (waitsOn(entityKeyOf(target.edit))(h) ? { ...h, givenUp } : h)));
  mark(true);
  if (!(await seeTheirs(core))) return mark(false);
  commit(held.current.filter((h) => h.givenUp !== true));
  refresh();
}
