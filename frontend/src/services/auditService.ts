/** The export audit API (`shared/src/api/audit.ts`): the server is told about an export before the file is made. */
import type { RecordExportRequest, RecordExportResponse } from '@intake/shared/api/audit';
import { endpoints } from '../config/api.ts';
import { post } from './api.ts';

export const auditService = {
  recordExport: (body: RecordExportRequest): Promise<RecordExportResponse> => post<RecordExportResponse>(endpoints.auditExports(), body, { harmless: true }),
};
