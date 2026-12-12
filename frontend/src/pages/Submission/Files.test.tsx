/** Files on the submitter's request page: the old name-only list is now the real Files area (T26). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { linkOpener } from '../../components/attachments/index.ts';
import { FakeAttachmentsApi, SAM } from '../../test/fakeAttachmentsApi.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeSubmissionApi;
let files: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  files = new FakeAttachmentsApi();
  files.install();
  fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
});
afterEach(() => {
  files.uninstall();
  fake.uninstall();
  vi.restoreAllMocks();
});

const openFiles = async () => {
  const app = renderApp('/submissions/a1');
  const summary = await screen.findByText('Files (0)');
  return { app, summary, details: summary.closest('details') as HTMLDetailsElement };
};

describe('the request page: files', () => {
  it('keeps Files closed with its count, and lists the files with their status and a way to open them when opened', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(linkOpener, 'open').mockImplementation(() => {});
    files.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    files.addFile({ displayName: 'quote.xlsx', status: 'scanning', uploadedBy: { name: 'Bea Lin', oid: 'u-bea' } });
    const { summary, details } = await openFiles();
    expect(details.open).toBe(false);
    await user.click(summary);
    const list = await within(details).findByRole('list', { name: 'Files on INN-2026-0003' });
    expect(within(list).getByText('No virus found by the sample check (local only, not a real scanner)')).toBeInTheDocument();
    expect(within(list).getByText('Checking for viruses (sample check, local only)')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Files (2)')).toBeInTheDocument());
    await user.click(within(list).getByRole('button', { name: 'Download workflow.pdf' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(expect.stringContaining('/api/local-blobs/'), 'workflow.pdf'));
  });

  it('refuses the wrong kind of file from here, saying what can be added', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { summary, details } = await openFiles();
    await user.click(summary);
    await within(details).findByRole('button', { name: /Choose a file/ });
    await user.upload(details.querySelector('input[type="file"]') as HTMLInputElement, new File([new Uint8Array(10)], 'setup.exe', { type: 'application/x-msdownload' }));
    expect(await within(details).findByRole('alert')).toHaveTextContent("setup.exe was not added. This kind of file can't be attached. You can attach PDF");
    expect(files.writes()).toEqual([]);
  });

  it('passes axe with the files listed', async () => {
    const user = userEvent.setup();
    files.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { app, summary, details } = await openFiles();
    await user.click(summary);
    await within(details).findByText('workflow.pdf');
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });
});
