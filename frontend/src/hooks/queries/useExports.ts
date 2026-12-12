/** Recording an export (page -> hook -> service). The call is a write, never cached, and never retried on its own. */
import type { RecordExportRequest } from '@intake/shared/api/audit';
import { useMutation } from '@tanstack/react-query';
import { auditService } from '../../services/auditService.ts';

export function useRecordExport() {
  return useMutation({ mutationFn: (body: RecordExportRequest) => auditService.recordExport(body), retry: false });
}
