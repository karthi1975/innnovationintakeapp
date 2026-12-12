// Request envelopes shared by the review routes.
import { z } from 'zod';

export const domainParams = z.object({ id: z.string().min(1).max(64), domain: z.string().min(1).max(60) });
/** The review's own version (0 for a review that was never changed). */
export const reviewVersion = z.number().int().min(0);

/** PATCH/POST bodies of the AI score and summary routes (T23). The use-case checks the values in plain words. */
export const decideScoreBody = z.object({
  suggestionId: z.string().min(1).max(64),
  decision: z.enum(['accept', 'edit', 'reject']),
  editedScore: z.number().finite().optional(),
  editedRationale: z.string().max(4000).optional(),
  expectedVersion: reviewVersion,
});

export const decideSummaryBody = z.object({
  suggestionId: z.string().min(1).max(64),
  decision: z.enum(['accept', 'edit', 'reject']),
  editedText: z.string().max(8000).optional(),
  expectedVersion: z.number().int().min(1),
});
