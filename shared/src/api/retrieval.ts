// Similar past requests, for staff only (ARCH-ai-assistance 2.3, 2.0.6 to 2.0.7, section 5). Pure types: the server and the browser import them.
//
// Routes:
//   GET  /api/submissions/{id}/similar                                   -> 200 SimilarResponse   (coordinator list; intake coordinator or admin)
//   GET  /api/submissions/{id}/similar/domains/{domain}                  -> 200 SimilarResponse   (one domain's list; coordinator, admin, or a reviewer of that domain the request is routed to)
//   POST /api/submissions/{id}/similar/{otherId}/not-similar             NotSimilarRequest -> 200 NotSimilarResponse  ("Not similar")
//   POST /api/submissions/{id}/similar/{otherId}/not-similar/undo        NotSimilarRequest -> 200 NotSimilarResponse  ("Show hidden", then undo)
// A requester gets 403 on all four, on their own request too. A request the caller cannot read answers exactly as GET submission does.
// The response never says how many candidates were left out for access reasons, and never carries a bare score.
import type { DomainId } from '../definitions/types.ts';
import type { DomainReviewStatus } from '../ports/models.ts';

/** How a match was found. */
export type SimilarMatchedBy = 'words' | 'meaning' | 'wordsAndMeaning';

/** Why the match is shown, from the live text of both requests. */
export type SimilarExplanation =
  | { kind: 'phrases'; phrases: string[] }
  | { kind: 'rareWords'; words: string[] }
  | { kind: 'meaning'; label: string; subjectExcerpt: string; otherExcerpt: string };

/** What a domain decided on a past request (domain view only). */
export interface SimilarDomainSignOff {
  domain: DomainId;
  status: DomainReviewStatus;
  /** The sign-off comment, when the domain signed off with one. */
  comment?: string;
}

/** The few things shown about a past request the reader may open. */
export interface SimilarRequestSummary {
  id: string;
  reference: string;
  title: string;
  /** The stage in words (for example "Decided"), never the stage id. */
  stageLabel: string;
  /** The decision, when the request is decided (for example "Approved"). */
  outcome?: string;
}

export interface SimilarItem extends SimilarRequestSummary {
  matchedBy: SimilarMatchedBy;
  explanation: SimilarExplanation;
  /** Domain view only: that domain's sign-off on the past request. */
  domainSignOff?: SimilarDomainSignOff;
}

/**
 * `ok`: the list (it may be empty).
 * `notAvailable`: this system cannot show similar requests yet; `items` is empty and the panel says so (no error page).
 *   `notSetUp`: no retrieval here, or the request type has no requests corpus. `notTunedYet`: the match thresholds are not set.
 *   `notIndexedYet`: this request is not in the index yet (a draft, or the index job has not run).
 * `unavailable`: the lookup failed or ran past its 5 s budget; the panel shows "Similar requests could not be loaded" with Retry.
 */
export type SimilarState = 'ok' | 'notAvailable' | 'unavailable';
export type SimilarReason = 'notSetUp' | 'notTunedYet' | 'notIndexedYet' | 'timeout' | 'failed';

export interface SimilarResponse {
  state: SimilarState;
  /** Present when `state` is not `ok`. */
  reason?: SimilarReason;
  /** `words`: the panel says "Matched by words only". `wordsAndMeaning`: "Matched by words and meaning (AI)". */
  rankedBy: 'words' | 'wordsAndMeaning';
  /** At most 5 (coordinator) or 3 (domain). */
  items: SimilarItem[];
  /** Past requests this audience marked "Not similar" that the reader may still open, for "Show hidden". */
  dismissed: SimilarRequestSummary[];
}

/** The body of the two "Not similar" routes: omit `domain` for the coordinator list, give it for that domain's list. */
export interface NotSimilarRequest {
  domain?: DomainId;
}

export interface NotSimilarResponse {
  otherId: string;
  /** True after "Not similar", false after undo. */
  hidden: boolean;
}
