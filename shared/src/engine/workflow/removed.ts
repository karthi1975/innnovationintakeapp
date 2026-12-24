// Whether a domain review still belongs to the request. Pure, on the stored routing (what the request was last routed to).
import type { DomainId } from '../../definitions/types.ts';

/**
 * A review is removed when its domain is not part of the stored routing:
 * - closed (a resolved misroute flag, or a send that dropped the domain) and not routed. A review closed by the decision is
 *   not removed: its domain stays routed.
 * - open but not routed: an orphan, left by an older send that dropped the domain without closing the review. With no stored
 *   routing yet (a stage before routing is computed) nothing can be an orphan.
 * A domain routed again (a misroute re-add, a new send) is final in the stored routing, so its reopened review is not removed.
 */
export function isRemovedReview(sub: { routing?: { results: readonly { domain: DomainId; final: boolean | null }[] } | undefined }, review: { domain: DomainId; closedAt?: string | undefined }): boolean {
  const results = sub.routing?.results;
  const routed = (results ?? []).some((r) => r.domain === review.domain && r.final === true);
  if (review.closedAt !== undefined) return !routed;
  return results !== undefined && !routed;
}
