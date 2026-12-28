/**
 * The steps this person really did, by request: the request's id and the version the server answered with. A page that does a step
 * (the workspace, governance, a review) records it where the answer arrives; a list uses the record once, on return, to tell the
 * person's own step (a row slides, nothing is said) from somebody else's change (the list says "The list has changed.").
 * Kept in memory for the visit; never in browser storage.
 */
const steps = new Map<string, number>();
/** A request has a version of its own and each IT domain's review has another: a record is kept for each. */
export const reviewScope = (domain: string): string => `review:${domain}`;
const keyOf = (id: string, scope: string): string => `${scope}/${id}`;

/** A step was done on `id`; the server's answer says the request is now at `version`. */
export function recordStep(id: string, version: number, scope = 'request'): void {
  steps.set(keyOf(id, scope), version);
}

/** The version the person's last step left `id` at, or undefined when they did none. */
export function stepVersionOf(id: string, scope = 'request'): number | undefined {
  return steps.get(keyOf(id, scope));
}

/** The record is used once: the list that showed it forgets it. */
export function takeStep(id: string, scope = 'request'): void {
  steps.delete(keyOf(id, scope));
}

/**
 * The command bar's "Assign to me" on a request: the version it left the request at. An open workspace page for that request follows it (it
 * was this person's own step), once; no other step is recorded here, so a page never follows a version it did not see.
 */
const barAssigns = new Map<string, number>();
export function recordBarAssign(id: string, version: number, scope = 'request'): void {
  barAssigns.set(keyOf(id, scope), version);
  recordOwnMove(id, { kind: 'exact', version }, scope); // the same queue as every other own move, so the order they happened in is kept
}
export function takeBarAssign(id: string, scope = 'request'): number | undefined {
  const v = barAssigns.get(keyOf(id, scope));
  barAssigns.delete(keyOf(id, scope));
  return v;
}

/**
 * What this person's OWN writes on a page moved, in the order they finished, for the page to follow (see `useSeenVersion`). Only what their write
 * moved: `exact` is a version the write itself answered with (it must be exactly one further, and, when `sent` is given, the write must have been sent at the version seen); `door` is a door save, which moves the review by one
 * only when it took an unassigned review (the first save), seen as the review going from not mine to mine. Anything else moved is not theirs.
 */
export type OwnMove = { kind: 'exact'; version: number; sent?: number } | { kind: 'door'; prev: { version: number; mine: boolean }; next: { version: number; mine: boolean } };
const ownMoves = new Map<string, OwnMove[]>();
export function recordOwnMove(id: string, move: OwnMove, scope = 'request'): void {
  ownMoves.set(keyOf(id, scope), [...(ownMoves.get(keyOf(id, scope)) ?? []), move]);
}
export function takeOwnMoves(id: string, scope = 'request'): OwnMove[] {
  const moves = ownMoves.get(keyOf(id, scope)) ?? [];
  ownMoves.delete(keyOf(id, scope));
  return moves;
}
/** Notes left by an earlier visit never count: a page drops them when it reads for the first time and when it goes away. */
export function discardNotes(id: string, scope = 'request'): void {
  ownMoves.delete(keyOf(id, scope));
  barAssigns.delete(keyOf(id, scope));
}

/** For tests. */
export function resetSteps(): void {
  steps.clear();
  barAssigns.clear();
  ownMoves.clear();
}
