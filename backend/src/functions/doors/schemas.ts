// Request envelopes shared by the door routes (the pipeline turns a failure into 400 + fieldErrors).
// Blank reasons and locations pass the envelope on purpose: the use-case answers 400 after it has checked who is asking.
import { z } from 'zod';

export const idParams = z.object({ id: z.string().min(1).max(64) });
export const requirementParams = idParams.extend({ rid: z.string().min(1).max(120) });
export const snapshotParams = requirementParams.extend({ n: z.coerce.number().int().min(1).max(100000) });

/** A progress item's own version (0 = nothing stored yet). */
export const progressVersion = z.number().int().min(0);

const MAX_QUESTIONS_PER_SAVE = 50;

export const saveAnswersBody = z.object({
  requirementId: z.string().min(1).max(120),
  answers: z
    .record(z.string().min(1).max(100), z.unknown())
    .refine((a) => Object.keys(a).length <= MAX_QUESTIONS_PER_SAVE, `Send at most ${MAX_QUESTIONS_PER_SAVE} answers at a time.`),
  baseRevs: z.record(z.string().min(1).max(100), z.number().int().min(0)),
  commit: z.boolean().optional(),
  confirmCarried: z.array(z.string().min(1).max(100)).max(MAX_QUESTIONS_PER_SAVE).optional(),
});

/** https only. The server never fetches it; the screen renders it with rel="noopener noreferrer". */
const httpsLink = z
  .string()
  .max(2000)
  .refine((v) => {
    try {
      return new URL(v.trim()).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Use a link that starts with https://.');

export const externalFormBody = z.object({
  statusId: z.string().min(1).max(100),
  reference: z.string().max(200).optional(),
  link: httpsLink.optional(),
  notes: z.string().max(5000).optional(),
  expectedVersion: progressVersion,
});

export const waiveBody = z.object({ reason: z.string().max(2000), expectedVersion: progressVersion });

export const recordedElsewhereBody = z.object({ location: z.string().max(2000), reason: z.string().max(2000), expectedVersion: progressVersion });

export const issueBody = z.object({ expectedSeq: z.number().int().min(0) });
