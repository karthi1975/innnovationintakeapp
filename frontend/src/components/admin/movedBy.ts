/** For a publish that was refused: who moved the draft, and whether this page has the newest. */
import { adminService } from '../../services/adminService.ts';
import type { DraftCore, Moved } from './draftEditor.ts';
import { isLater } from './draftStart.ts';

export async function movedBy({ typeId, self, rev, revs, origin, pending, chain }: DraftCore, since: number, now = since + 1): Promise<Moved> {
  while (pending.current > 0) await chain.current; // the person's own edit may be what moved it
  // A number that is not newer than the one that was sent says only that this page does not have the newest.
  const here = now > since && rev.current >= now;
  const isMine = (by: string): boolean => self === undefined || by === self;
  let known = revs.current;
  try {
    if (!here) {
      const { draft } = await adminService.getDraft(typeId);
      const start = draft?.start;
      if (isLater(origin.current.start, start)) return { by: start?.reason !== 'discarded' ? 'unknown' : isMine(start.by) ? 'me' : 'other', here };
      known = draft?.entityRevs ?? {};
    }
  } catch {
    return { by: 'unknown', here };
  }
  const newer = Object.values(known).filter((r) => r.rev > since);
  // A publish moves the draft and changes no item.
  return { by: newer.length === 0 ? 'unknown' : newer.every((r) => isMine(r.by)) ? 'me' : 'other', here };
}
