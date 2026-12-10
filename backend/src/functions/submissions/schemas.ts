// Request envelopes shared by the submission routes (the pipeline turns a failure into 400 + fieldErrors).
import { z } from 'zod';
import { MAX_PAGE_LIMIT } from '@intake/shared/api/common';

export const idParams = z.object({ id: z.string().min(1).max(64) });

export const pageQuery = {
  cursor: z.string().min(1).max(2000).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).optional(),
};

export const version = z.number().int().min(1);
