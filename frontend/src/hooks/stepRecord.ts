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

/** For tests. */
export function resetSteps(): void {
  steps.clear();
}
