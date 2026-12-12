/** The buttons: the audit call is made and answered before a file exists, and a failure is said in words (WCAG 2.1 AA). */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';

const log: string[] = [];
const recordExport = vi.fn();
vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => recordExport(b) } }));
vi.mock('./renderPdf.ts', () => ({
  renderPdf: async () => {
    log.push('render');
    return new Blob(['%PDF-'], { type: 'application/pdf' });
  },
}));
vi.mock('./saveBlob.ts', () => ({ saveBlob: (_b: Blob, name: string) => void log.push(`save ${name}`) }));

import { AppExportPdfButton } from './AppExportPdfButton.tsx';

const build = vi.fn(async () => {
  log.push('build');
  return { content: [{ text: 'x' }] };
});
const mount = () =>
  renderWithProviders(<AppExportPdfButton label="Export to PDF" scope="request" submissionId="R1" fileName="INN-2026-0007-request.pdf" build={build} />);

beforeEach(() => {
  log.length = 0;
  recordExport.mockReset();
  build.mockClear();
});

describe('AppExportPdfButton', () => {
  it('records scope, format and request first, then builds, renders and saves a file named by the reference', async () => {
    recordExport.mockImplementation(async () => void log.push('audit'));
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Export to PDF' }));
    await waitFor(() => expect(log).toContain('save INN-2026-0007-request.pdf'));
    expect(log).toEqual(['audit', 'build', 'render', 'save INN-2026-0007-request.pdf']);
    expect(recordExport).toHaveBeenCalledWith({ scope: 'request', format: 'pdf', submissionId: 'R1' });
    expect(await screen.findByRole('status')).toHaveTextContent('INN-2026-0007-request.pdf');
  });

  it('when the audit call fails, no file is made and the person is told in words', async () => {
    recordExport.mockRejectedValue(new Error('503'));
    const { container } = mount();
    await userEvent.click(screen.getByRole('button', { name: 'Export to PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not downloaded/i);
    expect(build).not.toHaveBeenCalled();
    expect(log).toEqual([]);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('cannot be started twice while it is working', async () => {
    let release!: () => void;
    recordExport.mockImplementation(() => new Promise<void>((r) => (release = r)));
    mount();
    const button = screen.getByRole('button', { name: 'Export to PDF' });
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: /Preparing/ }));
    expect(recordExport).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(log).toContain('save INN-2026-0007-request.pdf'));
  });
});
