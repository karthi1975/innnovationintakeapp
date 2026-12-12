/** "Download version N as PDF" for an issued document: made from that issued snapshot alone, never from the live answers. */
import type { DocumentSnapshotView } from '@intake/shared/api/doors';
import { AppExportPdfButton } from './AppExportPdfButton.tsx';
import { documentPdfDefinition } from './documentPdf.ts';
import { exportFileName } from './exportFileName.ts';

export interface IssuedDocumentExportContext {
  submissionId: string;
  reference?: string | undefined;
  requestTitle?: string | undefined;
  /** True when the request's data is sample data; the PDF then says "Sample". */
  sample: boolean;
  /** The person exporting (named in the footer, never in the file name). */
  exportedBy: string;
}

export function AppIssuedDocumentExport({ snapshot, context }: { snapshot: DocumentSnapshotView; context: IssuedDocumentExportContext }) {
  return (
    <AppExportPdfButton
      label="Download as PDF"
      ariaLabel={`Download as PDF, version ${snapshot.seq}`}
      scope="document"
      submissionId={context.submissionId}
      fileName={exportFileName({ kind: 'lean-business-case', reference: context.reference, version: snapshot.seq })}
      build={async () =>
        documentPdfDefinition(snapshot, { reference: context.reference, requestTitle: context.requestTitle, sample: context.sample, exportedBy: context.exportedBy, exportedOn: new Date().toISOString() })
      }
    />
  );
}
