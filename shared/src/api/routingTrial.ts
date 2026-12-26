// Trying the draft's routing rules on requests that were already sent (ARCH-all-screens ADR-S9). Part of the admin API: import it from admin.ts.
import type { DomainId, QuestionId } from '../definitions/types.ts';

/**
 * GET /api/admin/types/{typeId}/draft/routing-trial?domain. Admin only. Runs the rules published now and the draft's rules on the same
 * stored answers of the newest 500 sent requests. Rules only: what a person or the AI added or removed is not part of it, and neither are
 * drafts. Nothing is stored. A type with no published version has nothing to compare with: `tried` is 0 and the lists are empty.
 *
 * One request, per IT domain, is one of three. Changed: both rule sets decide, and differently (`added` or `removed`). Undecided: the draft
 * may change it, but the published or the draft's rule cannot decide, because an answer is missing (the question can be newer than the
 * request). Unchanged: both decide the same, or neither decides and nothing about the rule or what it reads is different.
 *
 * `domain` narrows the whole reply to that one IT domain: `perDomain` has its row only, `changed` only the requests it joins or leaves
 * (with nothing about other domains), and `undecided` only what is undecided for it. `tried` stays the same. A change of one rule can
 * also move a domain that joins by the count of the others (Project Management): leave `domain` out to see that.
 *
 * Errors: 403, 404 (no such type, or no draft), 400 (`domain` is in neither rule set), 422 `UNPROCESSABLE` (a rule of the draft cannot be
 * evaluated; `blockedBy` has one sentence per problem and `fieldErrors` the messages by entity key, `routingRule:<domain>`).
 */
export interface RoutingTrialQuery {
  domain?: DomainId | undefined;
}
export interface RoutingTrialResponse {
  /** The draft revision that was tried. */
  revision: number;
  /** Every request looked at, `changed` and `undecided` included. 0: there is no sent request, or no published version. */
  tried: number;
  /** Requests that could not be tried for some domain and are not in `changed`. The rest (`tried` less both) stay as they are. */
  undecided: number;
  /** Set when there are more sent requests than the newest 500 (by the date they entered their stage). */
  truncated?: true;
  /**
   * How many requests each domain gets by the published rules (`before`) and by the draft's (`after`). A request that is undecided for the
   * domain is in neither, so `after - before` is always the requests in `changed` that add it less those that remove it.
   */
  perDomain: { domain: DomainId; before: number; after: number }[];
  /** Newest first. A request is here when at least one domain changes; a domain it is undecided for is never listed. */
  changed: RoutingTrialChange[];
}
export interface RoutingTrialChange {
  id: string;
  reference?: string;
  title: string;
  added: DomainId[];
  removed: DomainId[];
  /**
   * The answers that brought each changed domain in: by the draft's rules for one in `added`, by the published rules for one in `removed`.
   * Closed questions only (yes or no, a choice), in display words: never typed text, a number or a name. A domain can have no entry, for
   * example when it was brought in by the count of other domains.
   */
  because: { domain: DomainId; questionId: QuestionId; answer: string }[];
}
