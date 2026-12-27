/** The rules of the server for a draft that began anew, for `fakeAdminApi.ts` (the server's own are in `madeOnAnotherDraft`). */
import type { DraftStart } from '@intake/shared/ports/models';

let made = 0;
export const startOf = (reason: DraftStart['reason'], by: string): DraftStart => ({ id: `draft-${(made += 1)}`, reason, by, at: new Date().toISOString() });

/** `start`: null on a draft stored before this was kept; left out by a server that does not tell, which refuses nothing. */
export function beganAnew(d: { revision: number; start?: DraftStart | null }, actor: string, req: { baseRevision: number; draftId?: string | null | undefined }): string | null {
  if (d.start === undefined) return null;
  const other = req.draftId !== undefined && req.draftId !== (d.start?.id ?? null) && !(d.start?.reason === 'discarded' && d.start.by === actor);
  if (!other && req.baseRevision <= d.revision) return null;
  const what =
    d.start?.reason === 'discarded' && d.start.by !== actor ? `${d.start.by} discarded the draft after you opened it.` : 'The form was loaded again after you opened it.';
  return `${what} Your change was not saved. Reload the page to see the draft as it is now.`;
}
