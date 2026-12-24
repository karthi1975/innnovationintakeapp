/** Files in the analyst workspace: a Files area in the side column that tells the analyst the submitter will see the file (T26). */
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAttachmentsApi, SAM } from '../../test/fakeAttachmentsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });
const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeWorkspaceApi;
let files: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  files = new FakeAttachmentsApi();
  files.actor = { oid: 'u-bea', name: 'Bea Lin', staff: true };
  files.install();
  fake.add({ id: 'r1' });
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  files.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  const app = renderApp('/submissions/r1/workspace');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  await userEvent.click(await screen.findByRole('button', { name: /^Details/ }));
  const rail = await screen.findByRole('dialog', { name: 'Details' });
  const summary = await within(rail).findByText('Files');
  return { app, rail, summary, details: summary.closest('details') as HTMLDetailsElement };
};

describe('the analyst workspace: files', () => {
  it('has a Files area in the Details corner, closed, that says the submitter will see what is added', async () => {
    const user = userEvent.setup();
    const { summary, details } = await open();
    expect(details.open).toBe(false);
    await user.click(summary);
    expect(await within(details).findByText('The submitter will see this file.')).toBeInTheDocument();
    expect(within(details).getByText('Do not upload patient information.')).toBeInTheDocument();
  });

  it('asks the analyst for a reason before removing a file someone else added', async () => {
    const user = userEvent.setup();
    files.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { summary, details } = await open();
    await user.click(summary);
    await user.click(await within(details).findByRole('button', { name: 'Remove workflow.pdf' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove workflow.pdf?' });
    await user.type(within(dialog).getByRole('textbox', { name: /Why are you removing it/ }), 'It showed a patient name.');
    await user.click(within(dialog).getByRole('button', { name: 'Remove workflow.pdf' }));
    await waitFor(() => expect(files.writes()).toEqual([{ method: 'DELETE', path: '/submissions/r1/attachments/f1', body: { reason: 'It showed a patient name.' } }]));
  });

  it('passes axe with the area open', async () => {
    const user = userEvent.setup();
    files.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { app, summary, details } = await open();
    await user.click(summary);
    await within(details).findByText('workflow.pdf');
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });
});
