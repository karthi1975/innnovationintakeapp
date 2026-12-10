// Request envelopes shared by the review routes.
import { z } from 'zod';

export const domainParams = z.object({ id: z.string().min(1).max(64), domain: z.string().min(1).max(60) });
/** The review's own version (0 for a review that was never changed). */
export const reviewVersion = z.number().int().min(0);
