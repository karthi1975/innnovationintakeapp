// Output types of the door-draft task, version 2 (`doorDraft@2`, ARCH-ai-assistance §2.4 C4): a short domain brief, drafted answers and
// comparisons with past requests. Types and bounds only; the checks that produce them are in backend/src/ai/tasks/doorDraft.ts.
//
// Every item is a SUGGESTION a person confirms. There is no decision, sign-off, rating or score field anywhere in this output.

/** At most this many brief points are kept; the rest are dropped. */
import type { PastContext } from './ai.ts';

export const MAX_BRIEF_POINTS = 4;
/** At most this many comparisons are kept. */
export const MAX_COMPARISONS = 3;
/** Longest comparison note (characters). */
export const MAX_COMPARISON_POINT_LENGTH = 300;

/** One past request given to the task as reference material (ARCH §2.4 step 3): the `PastContext` of shared/src/ports/ai.ts. */
export type DoorBriefPastContext = PastContext;

/** A point about THIS request that matters for the domain. `quote` is word for word from this request's own text. */
export interface BriefPoint {
  text: string;
  quote: string;
  /** The label of the question the quote was found under (ours, set by the code, never by the model). `quote` is the person's own words only. */
  quoteLabel?: string;
  /** The id of the question whose answer the quote was found in (set by the code from the matched line, never by the model). Absent on drafts made before it existed. */
  quoteQuestionId?: string;
}

/**
 * Something said about a past request, shown apart from the drafted answers. `quoteThere` is word for word from that past request's
 * own text; `quoteHere`, when present, is word for word from this request. `requestId` is the past request's id (a contextRef).
 */
export interface PastComparison {
  requestId: string;
  point: string;
  quoteHere?: string;
  quoteThere: string;
  /** The labels of the questions the quotes were found under (ours, set by the code). Absent for a past request's title and outcome. */
  quoteHereLabel?: string;
  quoteThereLabel?: string;
  /** The id of the question whose answer `quoteHere` was found in. Nothing is kept for the past request's side. */
  quoteHereQuestionId?: string;
}

/** A drafted answer: the shape of `doorDraft@1` (a question id, the proposed value, its quote from this request). */
export interface DoorDraftAnswer {
  questionId: string;
  value: unknown;
  quote: string;
  /** The id of the question whose answer the quote was found in (see {@link BriefPoint.quoteQuestionId}). */
  quoteQuestionId?: string;
}

/** What `doorDraft@2` keeps from one model reply. */
export interface DoorDraftBrief {
  answers: DoorDraftAnswer[];
  brief: BriefPoint[];
  /** Always empty when the job had no past requests (direct inference). */
  comparisons: PastComparison[];
}

/**
 * The stored payload of one suggestion made by `doorDraft@2`. An answer keeps the `doorDraft@1` payload shape exactly (no `kind`);
 * brief points and comparisons carry `kind`. All carry the door requirement they belong to.
 */
export type DoorDraftV2Payload =
  | (DoorDraftAnswer & { requirementId: string })
  | ({ kind: 'brief'; requirementId: string } & BriefPoint)
  | ({ kind: 'comparison'; requirementId: string } & PastComparison);
