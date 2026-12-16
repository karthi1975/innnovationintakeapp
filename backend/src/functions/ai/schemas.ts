// Request envelopes of the AI routes (the pipeline turns a failure into 400 + fieldErrors).
import { z } from 'zod';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { MAX_BATCH_DECISIONS, MAX_NARRATIVE_LENGTH } from '@intake/shared/api/ai';
import { REQUESTABLE_AI_TASK_KINDS } from '@intake/shared/definitions/registries';
import { idParams, version } from '../submissions/schemas.ts';

export const jobParams = idParams.extend({ jobId: z.string().min(1).max(64) });
export const suggestionParams = idParams.extend({ sid: z.string().min(1).max(64) });

/**
 * Slightly above the use-case's limit, so the use-case can say "too long" in plain words. A person may ask only for a REQUESTABLE kind:
 * `routingAdds` is queued after Send and is not in this list (ADR-RA9).
 */
export const requestJobBody = z.object({
  task: z.enum(REQUESTABLE_AI_TASK_KINDS),
  domain: z.string().min(1).max(64).optional(),
  narrative: z.string().max(MAX_NARRATIVE_LENGTH + 1000).optional(),
});

/** An answer value is validated by the shared engine in the use-case; here only its presence and size. */
export const decideBody = z.object({
  decision: z.enum(['accept', 'edit', 'reject']),
  editedValue: z.custom<AnswerValue>((v) => v !== undefined).optional(),
  expectedVersion: version.optional(),
  replaceExisting: z.boolean().optional(),
});

/** "Accept all": 1 to 50 decisions, each by suggestion id. Judged one by one in the use-case. */
export const decideBatchBody = z.object({
  expectedVersion: version,
  decisions: z
    .array(z.object({ suggestionId: z.string().min(1).max(64), decision: z.enum(['accept', 'reject']) }))
    .min(1, 'Choose at least one suggestion.')
    .max(MAX_BATCH_DECISIONS, `Decide at most ${MAX_BATCH_DECISIONS} suggestions at once.`),
});

export const doorDraftParams = idParams.extend({ rid: z.string().min(1).max(120) });
export const doorSuggestionParams = doorDraftParams.extend({ sid: z.string().min(1).max(64) });

/** The value is validated by the shared engine in the use-case; here only presence and size. */
export const decideDoorBody = z.object({
  decision: z.enum(['accept', 'edit', 'reject']),
  editedValue: z.custom<AnswerValue>((v) => v !== undefined).optional(),
  baseRev: z.number().int().min(0).optional(),
  replaceExisting: z.boolean().optional(),
});
