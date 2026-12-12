/** Files on the reviewer's page: the files of the request, and adding one during review (T26). */
import { configure, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAttachmentsApi, SAM } from '../../test/fakeAttachmentsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });
const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeReviewApi;
let files: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  files = new FakeAttachmentsApi();
  files.actor = { oid: 'sec-oid', name: 'Rae Security', staff: false };
  files.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  files.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  const app = renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
  const summary = await screen.findByText('Files');
  return { app, summary, details: summary.closest('details') as HTMLDetailsElement };
};

describe('the review page: files', () => {
  it('shows the request\'s files and says the submitter will see a file the reviewer adds', async () => {
    const user = userEvent.setup();
    files.addFile({ displayName: 'workflow.pdf', status: 'clean', uploadedBy: { ...SAM } });
    const { summary, details } = await open();
    expect(details.open).toBe(false);
    await user.click(summary);
    expect(await within(details).findByText('workflow.pdf')).toBeInTheDocument();
    expect(within(details).getByText('The submitter will see this file.')).toBeInTheDocument();
    expect(within(details).getByRole('button', { name: 'Download workflow.pdf' })).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Remove workflow.pdf' })).toBeNull();
  });

  it("shows the server's refusal in words when the reviewer may not add a file now", async () => {
    const user = userEvent.setup({ applyAccept: false });
    files.refuseStart = { code: 'WRONG_STAGE', message: 'Reviewers can attach files only during review, not in "Triage".' };
    const { summary, details } = await open();
    await user.click(summary);
    await within(details).findByRole('button', { name: /Choose a file/ });
    await user.upload(details.querySelector('input[type="file"]') as HTMLInputElement, new File([new Uint8Array(10)], 'review.pdf', { type: 'application/pdf' }));
    expect(await within(details).findByRole('alert')).toHaveTextContent('review.pdf was not added. Reviewers can attach files only during review, not in "Triage".');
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
