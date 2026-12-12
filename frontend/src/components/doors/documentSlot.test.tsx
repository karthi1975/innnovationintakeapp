/**
 * The document slot (D16): a required document is added right where it is asked for, tagged with its kind. Run
 * through `DoorWork` over the IT domain fake and the attachments fake, so what the server does with a tagged file
 * (complete every requirement that names the kind) is seen on the screen.
 */
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { DocumentKind, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { FakeAttachmentsApi } from '../../test/fakeAttachmentsApi.ts';
import { FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DoorWork, type DoorWorkProps } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const dialogRules = { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } };
const allowed = { allowed: true, reasons: [] };
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const hecvatKind: DocumentKind = {
  id: 'hecvat',
  label: 'HECVAT',
  description: 'The vendor security workbook, filled in by the vendor.',
  acceptedExtensions: ['xlsx'],
  templateUrl: null,
  extractor: 'hecvat4',
  contact: null,
};

const docRequirement = (id: string, domain: string, label: string): RequiredDocumentRequirement => ({
  id,
  domain,
  label,
  purpose: 'Shows how the vendor handles security.',
  status: 'active',
  settings: { responsible: ['ba'], openIn: ['triage'], blocks: { signOff: false, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'status' },
  contact: null,
  source: 'test',
  kind: 'requiredDocument',
  documentKindId: 'hecvat',
  minFiles: 1,
  allowRecordedElsewhere: true,
});

const REQUIREMENTS = [docRequirement('sec.hecvat', 'security', 'Security HECVAT'), docRequirement('comp.hecvat', 'compliance', 'Compliance HECVAT'), docRequirement('app.hecvat', 'applications', 'Applications HECVAT')];

const view = (r: RequiredDocumentRequirement, over: Partial<DoorRequirementView> = {}): DoorRequirementView =>
  requirementView({
    requirementId: r.id,
    domain: r.domain,
    kind: 'requiredDocument',
    label: r.label,
    state: 'notStarted',
    actions: { recordElsewhere: allowed, waive: allowed, unwaive: { allowed: false, reasons: ['Not waived.'] } },
    ...over,
  });

let doors: FakeDoorsApi;
let files: FakeAttachmentsApi;
beforeEach(() => {
  files = new FakeAttachmentsApi();
  files.serveMe = true;
  files.kinds = { hecvat: { label: 'HECVAT', accepted: ['xlsx'] } };
});
afterEach(() => {
  files.uninstall();
  doors.uninstall();
});

function definitionOf(withKinds = true): DoorWorkProps['definition'] {
  return { ...withDoorView(workspaceDefinition(), 'sectioned'), doorRequirements: REQUIREMENTS, ...(withKinds ? { documentKinds: [hecvatKind] } : {}) };
}

function Harness({ definition }: { definition: DoorWorkProps['definition'] }) {
  const overview = useDoorsOverview('r1');
  if (!overview.data) return null;
  return <DoorWork submissionId="r1" requestName="INN-2026-0007" overview={overview.data} definition={definition} requestAnswers={{}} />;
}

function open(views: DoorRequirementView[] = REQUIREMENTS.map((r) => view(r)), withKinds = true) {
  doors = new FakeDoorsApi(views);
  doors.install();
  files.doors = { holder: doors, asks: Object.fromEntries(REQUIREMENTS.map((r) => [r.id, { kindId: 'hecvat', minFiles: 1 }])) };
  files.install();
  return renderWithProviders(<Harness definition={definitionOf(withKinds)} />);
}

const item = async (label: string): Promise<HTMLElement> => within(await screen.findByRole('list', { name: 'What the IT domains need' })).getByRole('listitem', { name: label });
const xlsx = (name = 'hecvat.xlsx') => new File([new Uint8Array(500)], name, { type: XLSX });
const picker = () => userEvent.setup({ applyAccept: false });
const inputIn = (li: HTMLElement): HTMLInputElement => {
  const el = li.querySelector('input[type="file"]');
  if (!(el instanceof HTMLInputElement)) throw new Error('no file input');
  return el;
};

describe('the document slot', () => {
  it('says what the document is, which file types it takes before anything is chosen, and the patient-information warning', async () => {
    open();
    const li = await item('Security HECVAT');
    await within(li).findByRole('button', { name: 'Choose a file for Security HECVAT' });
    expect(within(li).getByText('HECVAT')).toBeInTheDocument();
    expect(within(li).getByText(/The vendor security workbook, filled in by the vendor\./)).toBeInTheDocument();
    expect(within(li).getByText('Accepted: Excel (.xlsx). Up to 25 MB each.')).toBeInTheDocument();
    expect(within(li).getByText('One file is needed.')).toBeInTheDocument();
    expect(within(li).getByText('No file has been added for this yet.')).toBeInTheDocument();
    expect(within(li).getByText('Do not upload patient information.')).toBeInTheDocument();
    // The slot is in the item itself, not behind a disclosure.
    expect(li.querySelector('details')).toBeNull();
    expect(inputIn(li)).toHaveAttribute('accept', '.xlsx');
  });

  it('refuses a file of another type before sending anything, saying which types the document takes', async () => {
    open();
    const li = await item('Security HECVAT');
    await within(li).findByRole('button', { name: 'Choose a file for Security HECVAT' });
    await picker().upload(inputIn(li), new File([new Uint8Array(50)], 'notes.pdf', { type: 'application/pdf' }));
    expect(await within(li).findByRole('alert')).toHaveTextContent('notes.pdf was not added. HECVAT must be Excel (.xlsx). This file is a .pdf file.');
    expect(files.writes()).toEqual([]);
  });

  it('tags the upload with the kind, and one file shows as satisfying every IT domain that names the kind', async () => {
    open();
    const sec = await item('Security HECVAT');
    await within(sec).findByRole('button', { name: 'Choose a file for Security HECVAT' });
    await picker().upload(inputIn(sec), xlsx());
    await within(sec).findByText(/hecvat\.xlsx was added\./);
    expect(files.calls.find((c) => c.method === 'POST')?.body).toEqual({ filename: 'hecvat.xlsx', contentType: XLSX, size: 500, documentKindId: 'hecvat' });
    for (const label of ['Security HECVAT', 'Compliance HECVAT', 'Applications HECVAT']) {
      const li = await item(label);
      await waitFor(() => expect(within(li).getByText('Complete')).toBeInTheDocument());
      expect(within(li).getByText('hecvat.xlsx')).toBeInTheDocument();
      expect(within(li).getByText('Not virus-scanned (local development)')).toBeInTheDocument();
    }
    expect(within(sec).getByText('These files also count for Compliance HECVAT and Applications HECVAT, which ask for the same document.')).toBeInTheDocument();
  });

  it("shows only the files of its own kind, and not a plain file of the request", async () => {
    files.addFile({ displayName: 'plain-sketch.pdf', status: 'clean' });
    files.addFile({ displayName: 'tagged.xlsx', status: 'clean', documentKindId: 'hecvat', contentType: XLSX });
    open();
    const li = await item('Security HECVAT');
    expect(await within(li).findByText('tagged.xlsx')).toBeInTheDocument();
    expect(within(li).queryByText('plain-sketch.pdf')).toBeNull();
  });

  it("shows the server's refusal in words when the screen was not told the kind's types", async () => {
    open(REQUIREMENTS.map((r) => view(r)), false);
    const li = await item('Security HECVAT');
    await within(li).findByRole('button', { name: 'Choose a file for Security HECVAT' });
    expect(within(li).getByText(/Accepted: PDF, Word \(\.docx\)/)).toBeInTheDocument();
    await picker().upload(inputIn(li), new File([new Uint8Array(50)], 'notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    expect(await within(li).findByRole('alert')).toHaveTextContent('notes.docx was not added. HECVAT must be Excel (.xlsx). This file is a .docx file.');
    expect(files.puts).toEqual([]);
  });

  it("shows the server's refusal of who or when in words (the right person at the wrong time)", async () => {
    files.refuseStart = { code: 'WRONG_STAGE', message: 'This requirement is open only while the request is in "In domain review".' };
    open();
    const li = await item('Security HECVAT');
    await within(li).findByRole('button', { name: 'Choose a file for Security HECVAT' });
    await picker().upload(inputIn(li), xlsx());
    expect(await within(li).findByRole('alert')).toHaveTextContent('hecvat.xlsx was not added. This requirement is open only while the request is in "In domain review".');
  });

  it('is not drawn for a requirement that is not open yet, which says why in words', async () => {
    open([view(REQUIREMENTS[0] as RequiredDocumentRequirement, { state: 'notOpenYet', reason: 'Opens at In domain review' })]);
    const li = await item('Security HECVAT');
    expect(within(li).getByText('Opens at In domain review')).toBeInTheDocument();
    expect(within(li).queryByRole('button', { name: /Choose a file/ })).toBeNull();
  });

  it('passes axe with a file in the slot', async () => {
    files.addFile({ displayName: 'tagged.xlsx', status: 'clean', documentKindId: 'hecvat', contentType: XLSX });
    const { container } = open();
    await within(await item('Security HECVAT')).findByText('tagged.xlsx');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the document slot while uploads are off (D-43)', () => {
  const off = () => {
    files.available = false;
  };

  it('offers no upload, and offers "Record where it is kept" when the server lets this person', async () => {
    off();
    open();
    const li = await item('Security HECVAT');
    expect(await within(li).findByText('Files cannot be added here yet.')).toBeInTheDocument();
    expect(within(li).queryByRole('button', { name: /Choose a file/ })).toBeNull();
    expect(within(li).queryByText('Do not upload patient information.')).toBeNull();
    expect(within(li).getByRole('button', { name: 'Record where Security HECVAT is kept' })).toHaveTextContent('Record where it is kept…');
  });

  it('asks where and why, says what is missing beside the box, and records both for the requirement', async () => {
    const user = userEvent.setup();
    off();
    open();
    const li = await item('Security HECVAT');
    await user.click(await within(li).findByRole('button', { name: 'Record where Security HECVAT is kept' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Record where Security HECVAT is kept: INN-2026-0007' });
    const record = within(dialog).getByRole('button', { name: 'Record where Security HECVAT is kept for INN-2026-0007' });
    await user.click(record);
    expect(await within(dialog).findByText('Say where the document is kept.')).toBeInTheDocument();
    expect(within(dialog).getByText('Say why it is kept outside the app.')).toBeInTheDocument();
    expect(files.calls.some((c) => c.path.endsWith('/recorded-elsewhere'))).toBe(false);
    await user.type(within(dialog).getByRole('textbox', { name: /Where is it kept/ }), 'x'.repeat(201));
    await user.click(record);
    expect(await within(dialog).findByText('Use at most 200 characters.')).toBeInTheDocument();
    await user.clear(within(dialog).getByRole('textbox', { name: /Where is it kept/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /Where is it kept/ }), 'Security shared drive, HECVAT folder');
    await user.type(within(dialog).getByRole('textbox', { name: /Why is it kept outside the app/ }), 'The vendor sent it under an NDA.');
    await user.click(record);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(files.calls.find((c) => c.path.endsWith('/recorded-elsewhere'))?.body).toEqual({
      location: 'Security shared drive, HECVAT folder',
      reason: 'The vendor sent it under an NDA.',
      expectedVersion: 0,
    });
    expect(await within(li).findByText(/Kept outside the app: Security shared drive, HECVAT folder\. Reason: “The vendor sent it under an NDA\.”/)).toBeInTheDocument();
    expect(within(li).getByText('Complete')).toBeInTheDocument();
  });

  it('says a failed record in the dialog and keeps what was typed', async () => {
    const user = userEvent.setup();
    off();
    open();
    const li = await item('Security HECVAT');
    await user.click(await within(li).findByRole('button', { name: 'Record where Security HECVAT is kept' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox', { name: /Where is it kept/ }), 'Shared drive');
    await user.type(within(dialog).getByRole('textbox', { name: /Why is it kept outside the app/ }), 'NDA');
    // Someone else recorded it first: the server's copy has moved on, the page's has not.
    doors.overview = { ...doors.overview, requirements: doors.overview.requirements.map((r, i) => (i === 0 ? { ...r, version: 3 } : r)) };
    await user.click(within(dialog).getByRole('button', { name: /Record where Security HECVAT is kept for/ }));
    expect(await within(dialog).findByText('It was not recorded.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Someone else changed this just now\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Where is it kept/ })).toHaveValue('Shared drive');
  });

  it('tells the person to ask the analyst to waive it when recording is not allowed, so it is never a dead end', async () => {
    off();
    open([
      view(REQUIREMENTS[0] as RequiredDocumentRequirement, {
        actions: {
          recordElsewhere: { allowed: false, reasons: ['This requirement cannot be recorded as kept outside the app.'] },
          waive: { allowed: false, reasons: ['Only an analyst can waive a requirement.'] },
          unwaive: { allowed: false, reasons: ['Not waived.'] },
        },
      }),
    ]);
    const li = await item('Security HECVAT');
    expect(await within(li).findByText(/This requirement cannot be recorded as kept outside the app\. Ask the analyst to waive it if the document is not needed\./)).toBeInTheDocument();
    expect(within(li).queryByRole('button', { name: /Record where/ })).toBeNull();
    expect(within(li).queryByRole('button', { name: /Choose a file/ })).toBeNull();
  });

  it('tells an analyst who can waive that waiving is the way out', async () => {
    off();
    open([
      view(REQUIREMENTS[0] as RequiredDocumentRequirement, {
        actions: { recordElsewhere: { allowed: false, reasons: ['This requirement cannot be recorded as kept outside the app.'] }, waive: allowed, unwaive: { allowed: false, reasons: ['Not waived.'] } },
      }),
    ]);
    const li = await item('Security HECVAT');
    expect(await within(li).findByText(/If the document is not needed, waive it with a reason\./)).toBeInTheDocument();
    expect(within(li).getByRole('button', { name: /^Waive/ })).toBeInTheDocument();
  });

  it('passes axe with the dialog open', async () => {
    const user = userEvent.setup();
    off();
    open();
    await user.click(await within(await item('Security HECVAT')).findByRole('button', { name: 'Record where Security HECVAT is kept' }));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, dialogRules)).toHaveNoViolations();
  });
});
