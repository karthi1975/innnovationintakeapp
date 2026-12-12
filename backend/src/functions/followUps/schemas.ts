// Request envelopes of the follow-up routes (T23). The use-case checks the wording in plain words.
import { z } from 'zod';
import { FOLLOW_UP_TYPES } from '@intake/shared/api/followUps';
import { idParams, version } from '../submissions/schemas.ts';

export const proposalParams = idParams.extend({ sid: z.string().min(1).max(64) });
export const followUpParams = idParams.extend({ fid: z.string().min(1).max(64) });

const edit = z.object({
  label: z.string().max(1000),
  help: z.string().max(2000).optional(),
  type: z.enum(FOLLOW_UP_TYPES),
  options: z.array(z.string().max(500)).max(20).optional(),
});

export const decideBody = z.object({
  decision: z.enum(['accept', 'edit', 'reject']),
  edited: edit.optional(),
  expectedVersion: version,
});

export const withdrawBody = z.object({ expectedVersion: version });

export const editBody = edit.extend({ expectedVersion: version });
