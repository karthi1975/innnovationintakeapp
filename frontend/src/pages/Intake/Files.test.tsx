/** Files on the intake form: a closed "Files (optional)" under the questions, read only when opened (T26). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeAttachmentsApi } from '../../test/fakeAttachmentsApi.ts';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeSubmissionApi;
let files: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  files = new FakeAttachmentsApi();
  files.install();
  fake.addDraft({ 'basics.title': 'Half' }, 'd1');
});
afterEach(() => {
  files.uninstall();
  fake.uninstall();
});

const openForm = async () => {
  const app = renderApp('/submissions/d1/edit?step=2');
  const summary = await screen.findByText('Files (0)');
  return { app, summary, details: summary.closest('details') as HTMLDetailsElement };
};

describe('the intake form: files', () => {
  it('has a closed Files area marked optional, and reads nothing until it is opened', async () => {
    const { details } = await openForm();
    expect(details.open).toBe(false);
    expect(within(details).getByText('optional')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(files.calls).toEqual([]);
  });

  it('adds a file from the form, with the warning and the limits, and the count follows', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { summary, details } = await openForm();
    await user.click(summary);
    const button = await within(details).findByRole('button', { name: /Choose a file to add to/ });
    expect(within(details).getByText('Do not upload patient information.')).toBeInTheDocument();
    expect(within(details).getByText(/Up to 25 MB each\./)).toBeInTheDocument();
    expect(button).toBeInTheDocument();
    const input = details.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(100)], 'sketch.pdf', { type: 'application/pdf' }));
    expect(await within(details).findByText(/sketch\.pdf was added\./)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Files (1)')).toBeInTheDocument());
  });

  it('says why nothing can be added when uploads are off, in the same place', async () => {
    const user = userEvent.setup();
    files.available = false;
    const { summary, details } = await openForm();
    await user.click(summary);
    expect(await within(details).findByText('Files cannot be added here yet.')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: /Choose a file/ })).toBeNull();
  });

  it('passes axe with the area open', async () => {
    const user = userEvent.setup();
    const { app, summary, details } = await openForm();
    await user.click(summary);
    await within(details).findByRole('button', { name: /Choose a file/ });
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });
});
