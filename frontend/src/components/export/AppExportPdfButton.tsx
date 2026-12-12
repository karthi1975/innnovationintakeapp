/**
 * AppExportPdfButton: one button that makes a PDF in the browser. It tells the server first (who, which request, scope,
 * format; never the content) and makes the file only after that succeeded. Success and failure are said in words, in a
 * live region, so a screen-reader user hears them. While it works the button stays focusable and says "Preparing".
 */
import { makeStyles } from '@fluentui/react-components';
import type { ExportScope } from '@intake/shared/api/audit';
import { useState } from 'react';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { useRecordExport } from '../../hooks/queries/useExports.ts';
import { density } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { renderPdf } from './renderPdf.ts';
import { runPdfExport, type PdfExportResult } from './runExport.ts';
import { saveBlob } from './saveBlob.ts';

export interface AppExportPdfButtonProps {
  label: string;
  scope: ExportScope;
  submissionId: string;
  /** Contains the reference number, never a person's name (see `exportFileName`). */
  fileName: string;
  /** Called only after the audit call succeeded. It may read more from the API; it returns the document definition. */
  build: () => Promise<TDocumentDefinitions>;
  /** Names what is exported, for a screen-reader user among several buttons ("Export to PDF: INN-2026-0007"). */
  ariaLabel?: string | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
});

export function AppExportPdfButton({ label, scope, submissionId, fileName, build, ariaLabel }: AppExportPdfButtonProps) {
  const styles = useStyles();
  const record = useRecordExport();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PdfExportResult | null>(null);

  const start = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await runPdfExport({ fileName, audit: () => record.mutateAsync({ scope, format: 'pdf', submissionId }), build, render: renderPdf, save: saveBlob }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root}>
      <AppButton variant="secondary" aria-label={busy ? undefined : ariaLabel} disabledFocusable={busy} onClick={() => void start()}>
        {busy ? 'Preparing the PDF…' : label}
      </AppButton>
      {result?.ok ? (
        <div role="status">
          <AppMessageBar intent="success" title="Downloaded">{`Saved as ${result.fileName}.`}</AppMessageBar>
        </div>
      ) : null}
      {result && !result.ok ? (
        <div role="alert">
          <AppMessageBar intent="error" title="No file was made">{result.message}</AppMessageBar>
        </div>
      ) : null}
    </div>
  );
}
