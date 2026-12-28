// After a file is removed, nothing on the screen still speaks of it as there: not the count, not "was added", not an old refusal.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AttachmentPollContext } from '../../hooks/queries/useAttachments.ts';
import { FakeAttachmentsApi, SAM } from '../../test/fakeAttachmentsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFilesDisclosure } from './AppFilesDisclosure.tsx';
import { countedFiles } from './attachmentWords.ts';

let fake: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeAttachmentsApi();
  fake.serveMe = true;
  fake.install();
});
afterEach(() => fake.uninstall());

const show = () =>
  renderWithProviders(
    <AttachmentPollContext.Provider value={20}>
      <AppFilesDisclosure submissionId="r1" requestName="INN-2026-0007" defaultOpen initialCount={0} />
    </AttachmentPollContext.Provider>,
  );
const file = (name: string, type = 'application/pdf'): File => new File([new Uint8Array(100)], name, { type });
const choose = async (container: HTMLElement, f: File): Promise<void> => {
  await screen.findByRole('button', { name: /Choose a file/ });
  await userEvent.setup({ applyAccept: false }).upload(container.querySelector('input[type="file"]') as HTMLInputElement, f);
};
const remove = async (name: string): Promise<void> => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Remove ${name}` }));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: `Remove ${name}` }));
  await screen.findByText(`${name} was removed.`);
};

describe('after a file is removed', () => {
  it('the count beside "Files" leaves out a removed file', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'clean', uploadedBy: { ...SAM } });
    fake.addFile({ displayName: 'A file was removed', status: 'removed', statusLabel: 'A file was removed', removal: { at: '2026-01-05T09:00:00.000Z' } });
    show();
    expect(await screen.findByText('Files (1)')).toBeInTheDocument();
    await remove('a.pdf');
    await waitFor(() => expect(screen.getByText('Files (0)')).toBeInTheDocument());
    expect(countedFiles([{ status: 'removed' }, { status: 'clean' }, { status: 'scanning' }])).toBe(2);
  });

  it('"was added" goes', async () => {
    const { container } = show();
    await choose(container, file('plan.pdf'));
    await screen.findByText(/plan\.pdf was added\./);
    await remove('plan.pdf');
    await waitFor(() => expect(screen.queryByText(/plan\.pdf was added/)).toBeNull());
  });

  it('an old refusal goes', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { container } = show();
    await choose(container, file('setup.exe', 'application/x-msdownload'));
    await screen.findByText(/setup\.exe was not added/);
    await remove('a.pdf');
    await waitFor(() => expect(screen.queryByText(/setup\.exe was not added/)).toBeNull());
  });

  it('"was removed" goes when another file is added', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { container } = show();
    await remove('a.pdf');
    await choose(container, file('b.pdf'));
    await screen.findByText(/b\.pdf was added\./);
    await waitFor(() => expect(screen.queryByText('a.pdf was removed.')).toBeNull());
  });
});

describe('the status in "was added"', () => {
  it('follows the virus check: it does not go on saying the file is being checked', async () => {
    fake.scanning = 'external';
    const { container } = show();
    await choose(container, file('plan.pdf'));
    await screen.findByText('plan.pdf was added. Being checked for viruses.');
    fake.finishScan(fake.files[0]!.id, 'clean');
    expect(await screen.findByText('plan.pdf was added. Ready: no virus found.')).toBeInTheDocument();
    expect(screen.queryByText(/was added\. Being checked/)).toBeNull();
  });
});
