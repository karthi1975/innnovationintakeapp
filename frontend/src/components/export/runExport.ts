// The one path every PDF export takes: record it, then make it. If the server cannot be told, no file is made at all.
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

export const AUDIT_FAILED_WORDS = 'The file was not downloaded because we could not record the export. Nothing was changed. Try again in a moment.';
export const BUILD_FAILED_WORDS = 'The file could not be made. Nothing was changed. Try again, and if it keeps happening tell the intake team.';

export interface PdfExportInput {
  fileName: string;
  /** Tells the server who, which request, scope and format. Must succeed before anything else runs. */
  audit: () => Promise<unknown>;
  /** Reads what the screen shows (fetching more if the export needs it) and returns the document definition. */
  build: () => Promise<TDocumentDefinitions>;
  render: (definition: TDocumentDefinitions) => Promise<Blob>;
  save: (blob: Blob, fileName: string) => void;
}

export type PdfExportResult = { ok: true; fileName: string } | { ok: false; message: string };

export async function runPdfExport(input: PdfExportInput): Promise<PdfExportResult> {
  try {
    await input.audit();
  } catch {
    return { ok: false, message: AUDIT_FAILED_WORDS };
  }
  try {
    const blob = await input.render(await input.build());
    input.save(blob, input.fileName);
    return { ok: true, fileName: input.fileName };
  } catch {
    return { ok: false, message: BUILD_FAILED_WORDS };
  }
}
