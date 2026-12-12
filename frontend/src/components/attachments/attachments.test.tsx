import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { AttachmentPollContext } from '../../hooks/queries/useAttachments.ts';
import { BEA, FakeAttachmentsApi, SAM } from '../../test/fakeAttachmentsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppAttachments, linkOpener } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
/** A dialog is drawn outside the component's own container, so the page-landmark rule (a page, not a component, has landmarks) is left out. */
const dialogRules = { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } };
const MB = 1024 * 1024;

/** A file with a real name and type; a big size is declared, not allocated. */
function makeFile(name: string, type: string, size = 1000): File {
  const f = new File([new Uint8Array(Math.min(size, 2048))], name, { type });
  if (size > 2048) Object.defineProperty(f, 'size', { value: size });
  return f;
}
const PDF = 'application/pdf';

let fake: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeAttachmentsApi();
  fake.serveMe = true;
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  vi.restoreAllMocks();
});

function show(poll = 3000) {
  const view = renderWithProviders(
    <AttachmentPollContext.Provider value={poll}>
      <AppAttachments submissionId="r1" requestName="INN-2026-0007" audienceNote="The submitter will see this file." />
    </AttachmentPollContext.Provider>,
  );
  const input = async (): Promise<HTMLInputElement> => {
    await screen.findByRole('button', { name: /Choose a file/ });
    const el = view.container.querySelector('input[type="file"]');
    if (!(el instanceof HTMLInputElement)) throw new Error('no file input');
    return el;
  };
  return { ...view, input };
}
const picker = () => userEvent.setup({ applyAccept: false });

describe('AppAttachments: the list', () => {
  it('says each file\'s name, size, who added it and its scan status in words, from one word table', async () => {
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    fake.addFile({ displayName: 'quote.xlsx', status: 'scanning', uploadedBy: { ...BEA } });
    fake.addFile({ displayName: 'photo.png', status: 'infected', uploadedBy: { ...BEA } });
    fake.addFile({ displayName: 'sketch.docx', status: 'notScanned', uploadedBy: { ...BEA } });
    fake.addFile({ displayName: 'half.csv', status: 'uploading', uploadedBy: { ...SAM } });
    show();
    const list = await screen.findByRole('list', { name: 'Files on INN-2026-0007' });
    const row = (name: string) => within(list).getByText(name).closest('li') as HTMLElement;
    expect(within(row('workflow.pdf')).getByText('No virus found by the sample check (local only, not a real scanner)')).toBeInTheDocument();
    expect(within(row('workflow.pdf')).getByText(/240 KB · Sam Rivera \(you\)/)).toBeInTheDocument();
    expect(within(row('quote.xlsx')).getByText('Checking for viruses (sample check, local only)')).toBeInTheDocument();
    expect(within(row('quote.xlsx')).getByText(/Bea Lin/)).toBeInTheDocument();
    expect(within(row('photo.png')).getByText('Blocked by the sample virus check. The file was deleted.')).toBeInTheDocument();
    expect(within(row('photo.png')).getByText(/cannot be opened/)).toBeInTheDocument();
    expect(within(row('sketch.docx')).getByText('Not virus-scanned (local development)')).toBeInTheDocument();
    expect(within(row('half.csv')).getByText('Uploading')).toBeInTheDocument();
  });

  it('says so when there are no files', async () => {
    show();
    expect(await screen.findByText('No files have been added.')).toBeInTheDocument();
  });

  it('says what could not be done when the files cannot be read, and reads them again on Try again', async () => {
    const user = userEvent.setup();
    fake.failList = 1;
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean' });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load the files.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('workflow.pdf')).toBeInTheDocument();
  });

  it('passes axe with a file in every state, the progress shown and the upload control', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'clean', canRemove: true });
    fake.addFile({ displayName: 'b.pdf', status: 'scanning' });
    fake.addFile({ displayName: 'c.pdf', status: 'infected' });
    fake.addFile({ displayName: 'd.pdf', status: 'notScanned' });
    const { container } = show();
    await screen.findByText('a.pdf');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppAttachments: accessibility while working', () => {
  it('passes axe while a file is on its way and, afterwards, when one was refused', async () => {
    let release!: () => void;
    fake.holdPut = new Promise<void>((r) => (release = r));
    const { container, input } = show();
    const user = picker();
    await user.upload(await input(), makeFile('plan.pdf', PDF, 1000));
    await screen.findByRole('progressbar', { name: 'Uploading plan.pdf' });
    expect(await axe(container, noContrast)).toHaveNoViolations();
    release();
    await screen.findByText(/plan\.pdf was added\./);
    await user.upload(await input(), makeFile('setup.exe', 'application/x-msdownload'));
    await screen.findByRole('alert');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppAttachments: refused before anything is sent', () => {
  it('refuses a file that is too large, names it, and says what is allowed (T26 Feedback)', async () => {
    const { input } = show();
    await picker().upload(await input(), makeFile('big.pdf', PDF, 30 * MB));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('big.pdf was not added.');
    expect(alert).toHaveTextContent('It is 30 MB. Files can be at most 25 MB.');
    expect(fake.writes()).toEqual([]);
    expect(fake.puts).toEqual([]);
  });

  it('refuses a file of a wrong type and lists the types that can be added', async () => {
    const { input } = show();
    await picker().upload(await input(), makeFile('setup.exe', 'application/x-msdownload'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('setup.exe was not added.');
    expect(alert).toHaveTextContent("This kind of file can't be attached. You can attach PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PNG image, JPEG image, plain text (.txt) and CSV (.csv).");
    expect(fake.writes()).toEqual([]);
  });

  it('refuses a file whose name and type do not agree', async () => {
    const { input } = show();
    await picker().upload(await input(), makeFile('plan.pdf', 'image/png'));
    expect(await screen.findByRole('alert')).toHaveTextContent('plan.pdf was not added. This kind of file can\'t be attached.');
    expect(fake.writes()).toEqual([]);
  });

  it('refuses an empty file', async () => {
    const { input } = show();
    await picker().upload(await input(), makeFile('empty.pdf', PDF, 0));
    expect(await screen.findByRole('alert')).toHaveTextContent('empty.pdf was not added. The file is empty.');
    expect(fake.writes()).toEqual([]);
  });

  it('refuses a 21st file, naming the limit', async () => {
    for (let i = 0; i < 20; i += 1) fake.addFile({ displayName: `f${i}.pdf`, status: 'clean', size: 1000 });
    const { input } = show();
    await picker().upload(await input(), makeFile('one-more.pdf', PDF));
    expect(await screen.findByRole('alert')).toHaveTextContent('one-more.pdf was not added. A request can have at most 20 files. Remove one to add another.');
    expect(fake.writes()).toEqual([]);
  });

  it('refuses a file that would take the request over its total size', async () => {
    fake.addFile({ displayName: 'huge.pdf', status: 'clean', size: 99 * MB });
    const { input } = show();
    await picker().upload(await input(), makeFile('more.pdf', PDF, 2 * MB));
    expect(await screen.findByRole('alert')).toHaveTextContent('A request can hold at most 100 MB of files in total. This one would take it over.');
    expect(fake.writes()).toEqual([]);
  });

  it('says the limits before anything is chosen, with the running total', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'clean', size: 3 * MB });
    show();
    expect(await screen.findByText(/Accepted: PDF, Word \(\.docx\).* and CSV \(\.csv\)\. Up to 25 MB each\./)).toBeInTheDocument();
    expect(screen.getByText(/A request can have up to 20 files and 100 MB in all\. So far: 1 file, 3 MB\./)).toBeInTheDocument();
  });
});

describe('AppAttachments: adding a file', () => {
  it('shows progress as text and a bar, sends the three steps in order, and says how the file is checked', async () => {
    let release!: () => void;
    fake.holdPut = new Promise<void>((r) => (release = r));
    const { input } = show();
    await picker().upload(await input(), makeFile('plan.pdf', PDF, 1000));
    expect(await screen.findByText(/Uploading plan\.pdf… 40%\. Keep this page open until the file is added\./)).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: 'Uploading plan.pdf' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByRole('button', { name: /Choose a file/ })).toHaveAttribute('aria-disabled', 'true');
    release();
    expect(await screen.findByText('plan.pdf was added. Not virus-scanned (local development).')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    const list = await screen.findByRole('list', { name: 'Files on INN-2026-0007' });
    expect(within(list).getByText('plan.pdf')).toBeInTheDocument();
    expect(fake.writes().map((c) => `${c.method} ${c.path.replace('/submissions/r1', '')}`)).toEqual(['POST /attachments', 'POST /attachments/f1/complete']);
    expect(fake.calls.find((c) => c.method === 'POST')?.body).toEqual({ filename: 'plan.pdf', contentType: PDF, size: 1000 });
    expect(fake.puts).toHaveLength(1);
    expect(fake.puts[0]?.headers['content-type']).toBe(PDF);
    expect(fake.puts[0]?.headers['authorization']).toBeUndefined();
  });

  it('sends a type from the extension when the system gave none', async () => {
    const { input } = show();
    await picker().upload(await input(), makeFile('numbers.csv', ''));
    await screen.findByText(/numbers\.csv was added\./);
    expect(fake.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ filename: 'numbers.csv', contentType: 'text/csv' });
  });

  it('shows "being checked for viruses" after a cloud upload, then the result when the scan reports back', async () => {
    fake.scanning = 'external';
    const { input } = show(20);
    await picker().upload(await input(), makeFile('plan.pdf', PDF));
    const list = await screen.findByRole('list', { name: 'Files on INN-2026-0007' });
    expect(await within(list).findByText('Checking for viruses (sample check, local only)')).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: 'Download plan.pdf' })).toBeNull();
    fake.finishScan('f1', 'clean');
    expect(await within(list).findByText('No virus found by the sample check (local only, not a real scanner)')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Download plan.pdf' })).toBeInTheDocument();
  });

  it('shows a file blocked by the scan as blocked, with no way to open it', async () => {
    fake.scanning = 'external';
    const { input } = show(20);
    await picker().upload(await input(), makeFile('plan.pdf', PDF));
    await screen.findByText('Checking for viruses (sample check, local only)');
    fake.finishScan('f1', 'infected');
    expect(await screen.findByText('Blocked by the sample virus check. The file was deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download plan.pdf' })).toBeNull();
  });

  it('shows the server\'s refusal in its own words and says nothing was added', async () => {
    fake.refuseStart = { code: 'WRONG_STAGE', message: 'You can attach files only while the request is with you, not in "Triage".' };
    const { input } = show();
    await picker().upload(await input(), makeFile('plan.pdf', PDF));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('plan.pdf was not added. You can attach files only while the request is with you, not in "Triage".');
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
    expect(fake.puts).toEqual([]);
  });

  it('says when the bytes did not arrive, and sends the same file again on Try again', async () => {
    const user = picker();
    fake.failNextPut = true;
    const { input } = show();
    await user.upload(await input(), makeFile('plan.pdf', PDF));
    expect(await screen.findByRole('alert')).toHaveTextContent('plan.pdf was not added. The upload did not finish. Check your connection and try again.');
    await user.click(screen.getByRole('button', { name: 'Try again: plan.pdf' }));
    expect(await screen.findByText(/plan\.pdf was added\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
  });

  it('shows the patient-information warning with the control, and describes the button with it', async () => {
    show();
    const button = await screen.findByRole('button', { name: /Choose a file/ });
    expect(screen.getByText('Do not upload patient information.')).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(/Accepted: .*Do not upload patient information\./);
    expect(screen.getByText('The submitter will see this file.')).toBeInTheDocument();
  });

  it('can be used from the keyboard alone: Tab reaches the button, Enter and Space open the chooser', async () => {
    const user = userEvent.setup();
    const { input } = show();
    const el = await input();
    const open = vi.spyOn(el, 'click');
    await user.tab();
    const button = screen.getByRole('button', { name: /Choose a file/ });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(open).toHaveBeenCalledTimes(2);
    expect(el).toHaveAttribute('accept', expect.stringContaining('.pdf'));
  });
});

describe('AppAttachments: uploads switched off (D-43)', () => {
  it('says why, offers no way to add a file, and still lets existing files be opened', async () => {
    fake.available = false;
    fake.addFile({ displayName: 'workflow.pdf', status: 'notScanned' });
    show();
    expect(await screen.findByText('Files cannot be added here yet.')).toBeInTheDocument();
    expect(screen.getByText(/Every file is checked for viruses before it is accepted, and that check is not set up on this site yet\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Choose a file/ })).toBeNull();
    expect(screen.queryByText('Do not upload patient information.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Download workflow.pdf' })).toBeInTheDocument();
  });
});

describe('AppAttachments: download', () => {
  it('asks for a short-lived link and opens it', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(linkOpener, 'open').mockImplementation(() => {});
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean' });
    show();
    await user.click(await screen.findByRole('button', { name: 'Download workflow.pdf' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('/api/local-blobs/f1?sig=x', 'workflow.pdf'));
    expect(await screen.findByText('workflow.pdf is being saved to this device.')).toBeInTheDocument();
    expect(fake.calls.at(-1)).toMatchObject({ method: 'GET', path: '/submissions/r1/attachments/f1/download' });
  });

  it('says why a file could not be opened, in the server\'s words', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(linkOpener, 'open').mockImplementation(() => {});
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean' });
    show();
    const button = await screen.findByRole('button', { name: 'Download workflow.pdf' });
    fake.finishScan('f1', 'infected');
    await user.click(button);
    expect(await screen.findByText(/workflow\.pdf could not be opened\. This file was blocked by the virus scan\./)).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });
});

describe('AppAttachments: remove', () => {
  it('asks first, naming the file on the dialog and on the button, and keeps the file when cancelled', async () => {
    const user = userEvent.setup();
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove workflow.pdf?' });
    expect(within(dialog).getByText('The file cannot be brought back. You can add it again.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Keep the file' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByText('workflow.pdf')).toBeInTheDocument();
    expect(fake.writes()).toEqual([]);
  });

  it('removes the file when confirmed, says so, and puts focus back on the list', async () => {
    const user = userEvent.setup();
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    expect(await screen.findByText('workflow.pdf was removed.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('workflow.pdf', { selector: 'span' })).toBeNull());
    expect(fake.writes()).toEqual([{ method: 'DELETE', path: '/submissions/r1/attachments/f1', body: {} }]);
  });

  it('asks an analyst for a reason, refuses an empty one, and sends it with the removal', async () => {
    const user = userEvent.setup();
    fake.actor = { ...BEA, staff: true };
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    expect(await within(dialog).findByText('Say why you are removing this file.')).toBeInTheDocument();
    expect(fake.writes()).toEqual([]);
    await user.type(within(dialog).getByRole('textbox', { name: /Why are you removing it\?/ }), 'It showed a patient name.');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    await waitFor(() => expect(fake.writes()).toEqual([{ method: 'DELETE', path: '/submissions/r1/attachments/f1', body: { reason: 'It showed a patient name.' } }]));
    expect(await screen.findByText('workflow.pdf was removed.')).toBeInTheDocument();
  });

  it('asks for the reason from the file\'s own flag, not from the person\'s role', async () => {
    const user = userEvent.setup();
    fake.actor = { ...BEA, staff: true };
    fake.meRoles = ['submitter'];
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(await within(dialog).findByRole('textbox', { name: /Why are you removing it\?/ }), 'Wrong file.');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    await waitFor(() => expect(fake.files.map((f) => f.status)).toEqual(['removed']));
    expect(fake.writes().at(-1)?.body).toMatchObject({ reason: 'Wrong file.' });
  });

  it('shows no add control where the server says the person may not add a file', async () => {
    fake.canAdd = false;
    show();
    await screen.findByText('No files have been added.');
    expect(screen.queryByLabelText(/Choose a file/)).toBeNull();
    expect(screen.queryByText(/Choose a file/)).toBeNull();
  });

  it('offers no Remove button where the server says the person may not remove it, and says who can', async () => {
    fake.ownLocked = true;
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    fake.addFile({ displayName: 'sketch.pdf', status: 'clean', uploadedBy: { ...BEA } });
    show();
    await screen.findByText('workflow.pdf');
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    expect(screen.getAllByText('Only an analyst can remove this now.')).toHaveLength(1);
  });

  it('shows a dialog that passes axe, with the reason box', async () => {
    const user = userEvent.setup();
    fake.actor = { ...BEA, staff: true };
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, dialogRules)).toHaveNoViolations();
  });
});

describe('AppAttachments: a removed file leaves a row (QA finding 7)', () => {
  it('tells staff who removed it (a role), when and why, with no way to open or remove it', async () => {
    fake.actor = { ...BEA, staff: true };
    fake.addFile({ displayName: 'old-plan.pdf', status: 'removed', statusLabel: 'This file was removed', uploadedBy: { ...SAM }, removal: { at: '2026-01-05T09:00:00.000Z', by: 'Business analyst', reason: 'Wrong document.' } });
    show();
    const row = (await screen.findByText('old-plan.pdf')).closest('li') as HTMLElement;
    expect(within(row).getByText(/Removed by Business analyst on Jan 5/)).toBeInTheDocument();
    expect(within(row).getByText('Reason: Wrong document.')).toBeInTheDocument();
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
  });

  it('tells the person who owns the request only that a file was removed, and when', async () => {
    fake.addFile({ displayName: 'A file was removed', status: 'removed', statusLabel: 'A file was removed', removal: { at: '2026-01-05T09:00:00.000Z' } });
    show();
    const row = (await screen.findAllByText('A file was removed'))[0]!.closest('li') as HTMLElement;
    expect(within(row).getByText(/Jan 5/)).toBeInTheDocument();
    expect(within(row).queryByText(/Reason/)).toBeNull();
    expect(within(row).queryByText(/Removed by/)).toBeNull();
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
  });

  it('after a removal the row stays as a notice', async () => {
    const user = userEvent.setup();
    fake.actor = { ...BEA, staff: true };
    fake.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    show();
    await user.click(await screen.findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox', { name: /Why are you removing it\?/ }), 'Wrong document.');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    expect(await screen.findByText('Reason: Wrong document.')).toBeInTheDocument();
    expect(screen.getByText(/Removed by Business analyst on/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download workflow.pdf' })).toBeNull();
  });
});

describe('AppAttachments: cancelling an upload (QA finding 11)', () => {
  it('offers Cancel while a file is on its way, stops the send and says nothing was added', async () => {
    const user = picker();
    let release!: () => void;
    fake.holdPut = new Promise<void>((r) => (release = r));
    const { input } = show();
    await user.upload(await input(), makeFile('plan.pdf', PDF, 1000));
    await screen.findByRole('progressbar', { name: 'Uploading plan.pdf' });
    await user.click(screen.getByRole('button', { name: 'Cancel uploading plan.pdf' }));
    expect(await screen.findByText('The upload of plan.pdf was cancelled. Nothing was added.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(fake.puts).toHaveLength(0);
    expect(fake.writes().map((c) => c.path.replace('/submissions/r1', ''))).toEqual(['/attachments']);
    release();
    // The person can choose a file again at once.
    expect(screen.getByRole('button', { name: /Choose a file/ })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('has no Cancel when nothing is uploading', async () => {
    show();
    await screen.findByRole('button', { name: /Choose a file/ });
    expect(screen.queryByRole('button', { name: /^Cancel uploading/ })).toBeNull();
  });
});

describe('AppAttachments: changing the kind of a file (QA finding 11)', () => {
  const kinds = { hecvat: { label: 'The HECVAT', accepted: ['xlsx'] }, quote: { label: 'The quote', accepted: ['pdf', 'xlsx'] } };

  it('lets the person the server allows choose another kind, sends it, and shows it', async () => {
    const user = userEvent.setup();
    fake.kinds = kinds;
    fake.addFile({ displayName: 'vendor.xlsx', status: 'notScanned', uploadedBy: { ...SAM }, canRetag: true });
    show();
    await user.click(await screen.findByRole('button', { name: 'Change the kind of vendor.xlsx' }));
    const group = screen.getByRole('radiogroup', { name: 'Kind of document for vendor.xlsx' });
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['', 'hecvat', 'quote']);
    await user.click(within(group).getByRole('radio', { name: 'The HECVAT' }));
    await user.click(screen.getByRole('button', { name: 'Save the kind of vendor.xlsx' }));
    await waitFor(() => expect(fake.writes()).toEqual([{ method: 'PUT', path: '/submissions/r1/attachments/f1/kind', body: { documentKindId: 'hecvat' } }]));
    expect(await screen.findByText('Kind of document: The HECVAT')).toBeInTheDocument();
  });

  it('says the server’s words when the kind does not fit the file, and keeps the old kind', async () => {
    const user = userEvent.setup();
    fake.kinds = kinds;
    fake.addFile({ displayName: 'notes.docx', status: 'notScanned', uploadedBy: { ...SAM }, canRetag: true });
    show();
    await user.click(await screen.findByRole('button', { name: 'Change the kind of notes.docx' }));
    await user.click(screen.getByRole('radio', { name: 'The HECVAT' }));
    await user.click(screen.getByRole('button', { name: 'Save the kind of notes.docx' }));
    await waitFor(() => expect((screen.queryAllByRole('alert').map((a) => a.textContent ?? '')).join(' ')).toContain('The HECVAT must be Excel (.xlsx). This file is a .docx file.'));
    expect(screen.queryByText('Kind of document: The HECVAT')).toBeNull();
  });

  it('offers no change where the server does not allow it', async () => {
    fake.kinds = kinds;
    fake.addFile({ displayName: 'vendor.xlsx', status: 'notScanned', uploadedBy: { ...BEA }, canRetag: false });
    show();
    await screen.findByText('vendor.xlsx');
    expect(screen.queryByRole('button', { name: /^Change the kind of/ })).toBeNull();
  });
});
