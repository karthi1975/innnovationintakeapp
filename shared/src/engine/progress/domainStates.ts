// One shape of progress for the IT domains of a request (ARCH-all-screens ADR-S2). Pure: it holds no access rule. The route that calls it
// decides who may read what ("who has it" and flags are added there, for staff only; a requester gets counts).
import type { DomainId } from '../../definitions/types.ts';
import type { RequirementState } from '../doors/types.ts';

export type DomainStateName = 'signedOff' | 'working' | 'waiting' | 'again';

export interface DomainState {
  domain: DomainId;
  label: string;
  state: DomainStateName;
  /** When it was signed off, or else when it was asked. */
  since: string;
}

/**
 * Whether one door requirement means somebody has worked on it: it is in progress, or it is complete and something was saved. A requirement
 * that is complete only because every question is optional, with nothing saved, is not work. The one rule for staff and requester alike.
 */
export const isWorking = (i: { state: RequirementState; touched?: boolean | undefined }): boolean => i.state === 'inProgress' || (i.state === 'complete' && i.touched === true);

export interface DomainStatesInput {
  /** The IT domains on the request now, in the order to show them. A domain not listed (removed) is left out, whatever is stored for it. */
  domains: readonly { domain: DomainId; label: string }[];
  /** The stored domain reviews. */
  reviews: readonly { domain: DomainId; status: 'awaiting' | 'signedOff' | 'needsReReview'; openedAt: string; signedOffAt?: string | undefined; answersHash?: string | undefined }[];
  /** What the sign-off hash of a domain is on the answers now. Without it a sign-off is never `again` by itself. */
  currentHash?: ((domain: DomainId) => string | undefined) | undefined;
  /** The state of each door requirement, per domain. Absent for a type with no domain questions: `working` is then never shown. */
  items?: readonly { domain: DomainId; state: RequirementState; touched?: boolean | undefined }[] | undefined;
  /** Used as `since` for a domain with no review yet (when the domains were asked). */
  since: string;
}

export function domainStates(input: DomainStatesInput): DomainState[] {
  return input.domains.map(({ domain, label }): DomainState => {
    const review = input.reviews.find((r) => r.domain === domain);
    const since = review?.openedAt ?? input.since;
    if (review?.status === 'needsReReview') return { domain, label, state: 'again', since: review.signedOffAt ?? since };
    if (review?.status === 'signedOff') {
      const now = input.currentHash?.(domain);
      const changed = review.answersHash !== undefined && now !== undefined && review.answersHash !== now;
      return { domain, label, state: changed ? 'again' : 'signedOff', since: review.signedOffAt ?? since };
    }
    const working = (input.items ?? []).some((i) => i.domain === domain && isWorking(i));
    return { domain, label, state: working ? 'working' : 'waiting', since };
  });
}

/** The sentence a screen reader gets with every progress bar: "5 IT domains: 1 signed off, 1 working on it, 3 waiting". Empty for none. */
export function domainStatesSentence(states: readonly Pick<DomainState, 'state'>[]): string {
  if (states.length === 0) return '';
  const n = (s: DomainStateName): number => states.filter((x) => x.state === s).length;
  const parts = [
    [n('signedOff'), 'signed off'],
    [n('working'), 'working on it'],
    [n('waiting'), 'waiting'],
    [n('again'), 'needs another look'],
  ] as const;
  const said = parts.filter(([count]) => count > 0).map(([count, words]) => `${count} ${words}`);
  return `${states.length} IT ${states.length === 1 ? 'domain' : 'domains'}: ${said.join(', ')}`;
}
