// The approved-sponsor rule (ARCH-approved-sponsors 3.2). Pure: the caller supplies the facts.
// Keyed on the field type, never on a question id.
import type { AnswerValue } from '../../definitions/types.ts';

/** What the rule needs to know about the approved list. */
export interface SponsorFacts {
  /** Ids of the sponsors that are active now. */
  activeIds: readonly string[];
  /** True only in the mock directory mode (a typed or searched name with no sponsor id is allowed). */
  directoryAllowed: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Why an approved-sponsor answer cannot be used, in plain language, or undefined when it can.
 * Judges only a well-shaped answer to an `approvedSponsor` question; shape is `validateAnswer`'s job.
 */
export function sponsorProblem(q: { type: string; label?: string }, value: AnswerValue | unknown, facts: SponsorFacts): string | undefined {
  if (q.type !== 'approvedSponsor') return undefined;
  if (!isObj(value) || typeof value['displayName'] !== 'string' || value['displayName'].trim() === '') return undefined;
  const name = value['displayName'];
  const id = value['sponsorId'];
  if (typeof id !== 'string' || id === '') {
    return facts.directoryAllowed ? undefined : `“${name}” is not on the approved list. Choose your sponsor from the list.`;
  }
  return facts.activeIds.includes(id) ? undefined : `${name} is no longer an approved sponsor. Choose another sponsor from the list.`;
}
