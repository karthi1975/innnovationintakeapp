// Request envelopes of the attachment routes (the pipeline turns a failure into 400 + fieldErrors).
// Limits and types are checked in the use-case, after it knows who is asking: a wrong person is 403 before a big file is 413.
import { z } from 'zod';

export const idParams = z.object({ id: z.string().min(1).max(64) });
export const attachmentParams = idParams.extend({ aid: z.string().min(1).max(64) });

export const startBody = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(150),
  size: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  documentKindId: z.string().min(1).max(120).nullish(),
});

/** The body may be left out; a BA or Admin must give a reason (the use-case asks for it once it knows who is asking). */
export const removeBody = z.object({ reason: z.string().max(2000).optional() }).optional();

export const retagBody = z.object({ documentKindId: z.string().min(1).max(120).nullable() });
