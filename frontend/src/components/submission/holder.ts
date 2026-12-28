/**
 * The one rule for "who has it now" (L2.5 consistency). Home, the Sent page and the request page all use it, so one request
 * never reads "With the intake team" beside "With IT domains".
 *
 * Order: the person is waiting on you (a draft, or a request for information) says "You"; a named assignee says the name;
 * a request whose IT domain reviews are open says "The IT domains"; anything else is with "The intake team". A request
 * that went back to the intake coordinator is with them, also while reviews that were asked are still open.
 */
import type { SubmitterView } from '@intake/shared/policy/project';

export const HOLDER_YOU = 'You';
export const HOLDER_DOMAINS = 'The IT domains';
export const HOLDER_INTAKE = 'The intake team';

type HolderInput = Pick<SubmitterView, 'assignee' | 'domainReviews'> & { infoRequest?: unknown; stage?: { id: string } };

/** Who has the request now, for the request page and the Sent page. `drafting` is true while the person still holds it. */
export function holderOf(v: HolderInput, drafting: boolean): string {
  // The server still sends the request for information after the reply: it is the person's to answer only while the request is asked.
  if (drafting || (v.infoRequest && (v.stage === undefined || v.stage.id === 'moreInfo'))) return HOLDER_YOU;
  if (v.assignee?.name) return v.assignee.name;
  if (v.stage?.id !== 'triage' && v.stage?.id !== 'assessment' && v.domainReviews.some((r) => r.status !== 'signedOff')) return HOLDER_DOMAINS;
  return HOLDER_INTAKE;
}

/** The line a list row adds for who has it: only a named person. The badge beside it already names the stage. */
export function namedHolder(assigneeName: string | undefined): string | undefined {
  return assigneeName ? `With ${assigneeName}` : undefined;
}
