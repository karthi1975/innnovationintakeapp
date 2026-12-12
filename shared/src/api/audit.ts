// Export audit (ARCH "Export (D-40)", D-47). The browser renders an export, so the server never sees the file; it is told
// first, and records who exported which request, in which scope and format. Never the content.
//
//   POST /api/audit/exports   RecordExportRequest -> 201 RecordExportResponse
//
// `scope: 'request'` is what the person's screen shows for the request (their projection); `scope: 'document'` is an issued
// document snapshot (e.g. the Lean Business Case). Both need `submissionId`, and the person must be allowed to read it.
// Errors: 401, 403 (cannot read that request), 404, 400 VALIDATION.
import type { IsoTimestamp } from '../ports/models.ts';

export const EXPORT_SCOPES = ['request', 'document'] as const;
export type ExportScope = (typeof EXPORT_SCOPES)[number];

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface RecordExportRequest {
  scope: ExportScope;
  format: ExportFormat;
  submissionId: string;
}

export interface RecordExportResponse {
  auditId: string;
  at: IsoTimestamp;
}

/** The history action written for an export (a staff-visible line; detail holds scope and format only). */
export const EXPORT_HISTORY_ACTION = 'export.recorded';
