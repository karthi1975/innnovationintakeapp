import { z } from 'zod';
import { EXPORT_FORMATS, EXPORT_SCOPES } from '@intake/shared/api/audit';

export const recordExportBody = z.object({
  scope: z.enum(EXPORT_SCOPES),
  format: z.enum(EXPORT_FORMATS),
  submissionId: z.string().min(1).max(64),
});
