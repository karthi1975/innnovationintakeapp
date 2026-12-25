/** What the decided and reopened governance page draws, and what it leaves out when there is nothing to put in it. */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { inGovernance, kit, openGovernance, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const decide = () => {
  inGovernance();
  fake().stage = 'decided';
  fake().answers = { ...fake().answers, 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-12-20' };
};

describe('a decided request seen by someone who cannot reopen it', () => {
  it('draws no foot strip, because there is nothing in it', async () => {
    decide();
    await openGovernance();
    await screen.findByRole('region', { name: 'The decision' });
    expect(document.querySelector('[data-pane-footer]')).toBeNull();
  });

  it('draws no empty "Summary for the committee" card when nothing was confirmed', async () => {
    new FakeAiStaffApi().install();
    decide();
    await openGovernance();
    await screen.findByRole('region', { name: 'The decision' });
    await waitFor(() => expect(screen.queryByText('Loading the summary…')).toBeNull());
    expect(screen.queryByRole('heading', { name: 'Summary for the committee' })).toBeNull();
    expect(screen.queryByText('Summary for the committee')).toBeNull();
  });

  it('keeps the card when a summary was confirmed', async () => {
    const ai = new FakeAiStaffApi();
    ai.install();
    ai.summary.confirmed = { text: 'The confirmed summary.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    decide();
    await openGovernance();
    expect(await screen.findByText('The confirmed summary.')).toBeInTheDocument();
  });
});

describe('after a reopen', () => {
  it('says where the request is and when governance opens, true whether or not the domains still stand signed off', async () => {
    inGovernance();
    fake().stage = 'assessment';
    await openGovernance();
    expect(await screen.findByText(/This request is in “.+”\. Governance opens after IT domain review\./)).toBeInTheDocument();
    expect(screen.queryByText(/Governance opens when every IT domain has signed off/)).toBeNull();
  });
});
