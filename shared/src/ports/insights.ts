// Output types of the governance summary, version 2 (`committeeSummary@2`, ARCH-ai-assistance §2.5 C5, ADR-R8, ADR-A10).
// Types and bounds only; the checks that produce them are in backend/src/ai/tasks/committeeSummary.ts.
//
// Every item is a SUGGESTION the governance lead confirms before anyone else sees it. There is no decision, recommendation, score,
// rating or ranking field anywhere in this output, and no prose summary: the decision state shown comes from the workflow engine.

/** At most this many points are kept; the rest are dropped. */
export const MAX_INSIGHT_POINTS = 10;
/** At most this many differences ("where the domains differ") are kept. */
export const MAX_INSIGHT_DIFFERENCES = 3;
/** Longest text of a point or a difference (characters). */
export const MAX_INSIGHT_TEXT_LENGTH = 300;

/**
 * The section a statement came from: `request` (the requester's answers), `door:<domain id>` (that domain's COMMITTED door answers)
 * or `signoff:<domain id>` (that domain's sign-off status and comment).
 */
export type InsightSectionId = 'request' | `door:${string}` | `signoff:${string}`;

/** A quote and the section it was found in word for word. The code checked it against THAT section and no other. */
export interface InsightQuote {
  section: InsightSectionId;
  quote: string;
  /** The label of the question the quote was found under (ours, set by the code, never by the model). The quote itself is the person's own words only. */
  quoteLabel?: string;
}

/** One statement. `section` and `quote` are checked in code: the quote is word for word in that section. */
export interface InsightPoint {
  text: string;
  section: InsightSectionId;
  quote: string;
  /** As on {@link InsightQuote}. */
  quoteLabel?: string;
}

/** Where two sections disagree or one leaves a condition the other does not meet: two quotes from two DIFFERENT sections. */
export interface InsightDifference {
  text: string;
  first: InsightQuote;
  second: InsightQuote;
}

/** A routed domain with nothing committed yet (no committed door answer and no sign-off). Named by the code, never by the model. */
export interface InsightNothingYet {
  domain: string;
  /** The domain's label, for the page. */
  label: string;
}

/** What `committeeSummary@2` keeps from one model reply. */
export interface CommitteeInsights {
  points: InsightPoint[];
  differences: InsightDifference[];
  /** Always computed by the code from the request, whatever the model returned. */
  nothingYet: InsightNothingYet[];
}

/**
 * The stored payload of the one suggestion `committeeSummary@2` makes. `text` and `quotes` keep the version 1 shape exactly, so the
 * existing draft view and the confirm, edit and reject flow work unchanged: `text` is written by the CODE from the kept items (each
 * credited to its section: "Security wrote: “…”"), never by the model, and `quotes` lists the kept quotes.
 */
export interface CommitteeInsightsPayload extends CommitteeInsights {
  version: 2;
  text: string;
  quotes: string[];
}

/** The section id of a domain's door answers or sign-off. */
export const doorSectionId = (domain: string): InsightSectionId => `door:${domain}`;
export const signoffSectionId = (domain: string): InsightSectionId => `signoff:${domain}`;

/** The domain a section id names, or undefined for `request`. */
export const domainOfSection = (id: InsightSectionId): string | undefined => (id === 'request' ? undefined : id.slice(id.indexOf(':') + 1));

export const isCommitteeInsightsPayload = (p: unknown): p is CommitteeInsightsPayload =>
  typeof p === 'object' && p !== null && (p as { version?: unknown }).version === 2 && Array.isArray((p as CommitteeInsightsPayload).points) && Array.isArray((p as CommitteeInsightsPayload).differences);
