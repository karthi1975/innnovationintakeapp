// File names carry the reference number and the kind of file, never a person's name or a title.
export interface ExportFileNameInput {
  kind: 'request' | 'lean-business-case';
  reference?: string | undefined;
  version?: number | undefined;
}

export function exportFileName({ kind, reference, version }: ExportFileNameInput): string {
  const safe = (reference ?? '').replace(/[^A-Za-z0-9-]/g, '');
  return `${safe === '' ? 'draft' : safe}-${kind}${version !== undefined ? `-v${version}` : ''}.pdf`;
}
