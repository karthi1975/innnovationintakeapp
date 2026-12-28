import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { draftSummary, FakeAiStaffApi } from '../../../test/fakeAiStaffApi.ts';
import { renderAi } from '../../../test/renderAi.tsx';
import { AppCommitteeSummary } from './AppCommitteeSummary.tsx';
import { AppConfirmedSummary } from './AppConfirmedSummary.tsx';

let fake: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const open = () => renderAi(<AppCommitteeSummary submissionId="r1" requestName="INN-2026-0007" />);
const draftNow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
  await screen.findByText('Draft, not confirmed');
};

describe('the committee summary is a draft until the analyst confirms it', () => {
  it('asks for a draft, shows it labelled "Draft, not confirmed" with the words it rests on, and says the submitter cannot see it', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(fake.writes()[0]).toMatchObject({ path: '/submissions/r1/ai-jobs', body: { task: 'committeeSummary' } });
    expect(screen.getByText(draftSummary().text)).toBeInTheDocument();
    expect(screen.getByText('A tablet checklist that writes back to the record.')).toBeInTheDocument();
    expect(screen.getByText(/The submitter cannot see it until you confirm it/)).toBeInTheDocument();
    expect(screen.queryByText(/Confirmed by/)).toBeNull();
  });

  it('confirming names who confirmed it and drops the draft label', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Confirm the summary' }));
    expect(await screen.findByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
    expect(fake.writes().at(-1)).toMatchObject({ path: '/submissions/r1/committee-summary/decision', body: { suggestionId: 'sg-sum-1', decision: 'accept', expectedVersion: 7 } });
  });

  it('edits the text before confirming, and rejects without confirming anything', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Edit the summary' }));
    const box = await screen.findByRole('textbox', { name: /Your summary/ });
    await user.clear(box);
    await user.type(box, 'My own words.');
    await user.click(screen.getByRole('button', { name: 'Confirm my edited summary' }));
    expect(await screen.findByText('My own words.')).toBeInTheDocument();
    expect(fake.writes().at(-1)?.body).toMatchObject({ decision: 'edit', editedText: 'My own words.' });
  });

  it('rejecting drops the draft', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Reject the draft summary' }));
    await screen.findByRole('button', { name: 'Draft the committee summary with AI' });
    expect(screen.queryByText(/Confirmed by/)).toBeNull();
  });

  it('says in words when the AI is not available, and keeps the page', async () => {
    fake.outcome = { failed: 'unavailable' };
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The AI service could not be reached.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft the committee summary with AI' })).toBeInTheDocument();
  });

  it('says why a draft cannot be asked for yet', async () => {
    fake.summary.request = { allowed: false, reasons: ['The summary is written in the governance stage.'] };
    open();
    expect(await screen.findByText('The summary is written in the governance stage.')).toBeInTheDocument();
  });

  it('has no axe violations as a draft and as a confirmed summary', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await draftNow(user);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Confirm the summary' }));
    await screen.findByText(/Confirmed by Bea Lin/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the read-only summary on the governance page never shows a draft', () => {
  it('shows the confirmed text and who confirmed it', async () => {
    fake.summary.confirmed = { text: 'Confirmed words.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    fake.summary.draft = draftSummary();
    renderAi(<AppConfirmedSummary submissionId="r1" />);
    expect(await screen.findByText('Confirmed words.')).toBeInTheDocument();
    expect(screen.getByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
    expect(screen.queryByText(draftSummary().text)).toBeNull();
  });

  it('says in words when the answers changed after it was confirmed, and keeps the confirmed text', async () => {
    fake.summary.confirmed = { text: 'Confirmed words.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false, outdated: true, outdatedLabel: 'Confirmed before the answers changed' };
    renderAi(<AppConfirmedSummary submissionId="r1" />);
    expect(await screen.findByText('Confirmed words.')).toBeInTheDocument();
    expect(screen.getByText('Confirmed before the answers changed')).toBeInTheDocument();
  });

  it('says who edited it by the word of the request type: the intake coordinator on an IT request, else the analyst', async () => {
    fake.summary.confirmed = { text: 'Edited words.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: true, editor: 'the intake coordinator' };
    const { unmount } = renderAi(<AppConfirmedSummary submissionId="r1" />);
    expect(await screen.findByText(/Edited by the intake coordinator from the AI draft/)).toBeInTheDocument();
    unmount();
    delete fake.summary.confirmed.editor;
    renderAi(<AppConfirmedSummary submissionId="r1" />);
    expect(await screen.findByText(/Edited by the analyst from the AI draft/)).toBeInTheDocument();
  });

  it('says there is none yet when only a draft exists', async () => {
    fake.summary.draft = draftSummary();
    renderAi(<AppConfirmedSummary submissionId="r1" />);
    expect(await screen.findByText('No confirmed summary yet. A draft is not shown here.')).toBeInTheDocument();
    expect(screen.queryByText(draftSummary().text)).toBeNull();
    await waitFor(() => expect(fake.writes()).toHaveLength(0));
  });
});

describe('a summary job that ends with nothing usable says so', () => {
  it('tells the person the AI could not make a summary, and offers to try again', async () => {
    fake.outcome = 'empty';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not produce a summary from this request');
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
