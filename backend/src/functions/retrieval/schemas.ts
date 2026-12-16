import { z } from 'zod';

export const similarParams = z.object({ id: z.string().min(1).max(64) });
export const similarDomainParams = z.object({ id: z.string().min(1).max(64), domain: z.string().min(1).max(64) });
export const notSimilarParams = z.object({ id: z.string().min(1).max(64), otherId: z.string().min(1).max(64) });
/** Omit `domain` for the coordinator list; give it for that domain's list. */
export const notSimilarBody = z.object({ domain: z.string().min(1).max(64).optional() }).strict().optional();
