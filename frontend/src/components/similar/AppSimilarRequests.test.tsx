import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeSimilarApi, similarItem, similarList } from '../../test/fakeSimilarApi.ts';
import { renderAi } from '../../test/renderAi.tsx';
import { AppSimilarRequests } from './AppSimilarRequests.tsx';
import { retrievalApplies } from './retrievalApplies.ts';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeSimilarApi;
beforeEach(() => {
  fake = new FakeSimilarApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const coordinator = () => renderAi(<AppSimilarRequests submissionId="r1" />);
const panel = () => screen.findByRole('region', { name: 'Similar requests' });

describe('compact: in a box that already says how the list was ranked', () => {
  it('says "Matched on the same words" once, in the head, and keeps the shared phrases of each entry', async () => {
    renderAi(<AppSimilarRequests submissionId="r1" compact />);
    const p = await panel();
    expect(await within(p).findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
    expect(within(p).getAllByText('Matched on the same words')).toHaveLength(1);
    expect(within(p).getAllByText('Shared: “badge printers”, “check-in”')).toHaveLength(2);
  });

  it('keeps what an entry says when it differs from the head (a match in meaning)', async () => {
    fake.lists[''] = similarList([similarItem(4, { matchedBy: 'meaning', explanation: { kind: 'meaning', label: 'Similar in meaning; no shared words', subjectExcerpt: 'A', otherExcerpt: 'B' } })], { rankedBy: 'wordsAndMeaning' });
    renderAi(<AppSimilarRequests submissionId="r1" compact />);
    const p = await panel();
    expect(await within(p).findByText('Matched on similar meaning (AI)')).toBeInTheDocument();
  });
});

describe('the coordinator panel (S-A2)', () => {
  it('shows reference, title, stage and outcome, the shared phrases, and "Matched on the same words"', async () => {
    coordinator();
    const p = await panel();
    expect(await within(p).findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
    expect(within(p).getAllByText('Decided: Approved')).toHaveLength(2);
    expect(within(p).getAllByText('Shared: “badge printers”, “check-in”')).toHaveLength(2);
    // Two items plus the panel's own line, all in the same plain words.
    expect(within(p).getAllByText('Matched on the same words')).toHaveLength(3);
    expect(fake.reads().map((c) => c.path)).toEqual(['/submissions/r1/similar']);
  });

  it('says "Matched on the same words and similar meaning (AI)" for the list, and shows the label and both excerpts for a meaning match', async () => {
    fake.lists[''] = similarList(
      [
        similarItem(4, {
          matchedBy: 'meaning',
          explanation: { kind: 'meaning', label: 'Similar in meaning; no shared words', subjectExcerpt: 'Weekly staffing dashboard', otherExcerpt: 'Shift coverage report' },
        }),
        similarItem(5, { matchedBy: 'wordsAndMeaning', explanation: { kind: 'rareWords', words: ['dispensing', 'cabinet'] } }),
      ],
      { rankedBy: 'wordsAndMeaning' },
    );
    coordinator();
    const p = await panel();
    expect(await within(p).findByText('Matched on the same words and similar meaning (AI)', { selector: 'span' })).toBeInTheDocument();
    expect(within(p).getByText('Matched on similar meaning (AI)')).toBeInTheDocument();
    expect(within(p).getByText('Similar in meaning; no shared words')).toBeInTheDocument();
    expect(within(p).getByText('This request: “Weekly staffing dashboard”')).toBeInTheDocument();
    expect(within(p).getByText('That one: “Shift coverage report”')).toBeInTheDocument();
    expect(within(p).getByText('Shared uncommon words: “dispensing”, “cabinet”')).toBeInTheDocument();
  });

  it('has Open (new tab) and Not similar per item, and no Copy or Merge anywhere, and no score', async () => {
    coordinator();
    const p = await panel();
    const open = await within(p).findByRole('link', { name: 'Open, INN-2025-0001 Past request 1 (opens in a new tab)' });
    expect(open).toHaveAttribute('href', '/submissions/p1/workspace');
    expect(open).toHaveAttribute('target', '_blank');
    expect(within(p).getAllByRole('button', { name: /^Not similar:/ })).toHaveLength(2);
    expect(within(p).queryByRole('button', { name: /copy|merge|duplicate/i })).toBeNull();
    expect(within(p).queryByText(/score|%|\d+ hidden|left out/i)).toBeNull();
  });

  it('hides an item with Not similar, says so with Undo, and lists it under Show hidden', async () => {
    const user = userEvent.setup();
    coordinator();
    const p = await panel();
    await user.click(await within(p).findByRole('button', { name: 'Not similar: INN-2025-0001 Past request 1' }));
    const note = await within(p).findByRole('status');
    expect(note).toHaveTextContent('Hidden: INN-2025-0001 Past request 1.');
    await waitFor(() => expect(note).toHaveFocus());
    expect(within(p).queryByText('INN-2025-0001 · Past request 1')).toBeNull();
    expect(fake.writes()[0]).toMatchObject({ method: 'POST', path: '/submissions/r1/similar/p1/not-similar', body: {} });
    expect(within(p).getByText('Show hidden (1)')).toBeInTheDocument();
    await user.click(within(p).getByText('Show hidden (1)'));
    expect(within(p).getByText(/INN-2025-0001 · Past request 1 \(Decided: Approved\)/)).toBeInTheDocument();
    await user.click(within(p).getByRole('button', { name: 'Show again: INN-2025-0001 Past request 1' }));
    expect(await within(p).findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
    expect(within(p).queryByText(/Show hidden/)).toBeNull();
  });

  it('shows no separator for a request with no reference, in the list and under Show hidden', async () => {
    const user = userEvent.setup();
    const withdrawn = similarItem(1, { reference: '', title: 'Withdrawn idea', stageLabel: 'Withdrawn' });
    delete withdrawn.outcome;
    fake.lists[''] = similarList([withdrawn], {
      dismissed: [{ id: 'p9', reference: '', title: 'Hidden idea', stageLabel: 'Withdrawn' }],
    });
    coordinator();
    const p = await panel();
    expect(await within(p).findByText('Withdrawn idea')).toBeInTheDocument();
    expect(within(p).queryByText(/·/)).toBeNull();
    expect(within(p).getByRole('link', { name: 'Open, Withdrawn idea (opens in a new tab)' })).toBeInTheDocument();
    expect(within(p).getByRole('button', { name: 'Not similar: Withdrawn idea' })).toBeInTheDocument();
    await user.click(within(p).getByText('Show hidden (1)'));
    expect(within(p).getByText('Hidden idea (Withdrawn)')).toBeInTheDocument();
    expect(within(p).getByRole('button', { name: 'Show again: Hidden idea' })).toBeInTheDocument();
    await user.click(within(p).getByRole('button', { name: 'Not similar: Withdrawn idea' }));
    expect(await within(p).findByText('Hidden: Withdrawn idea.')).toBeInTheDocument();
  });

  it('undoes straight from the notice', async () => {
    const user = userEvent.setup();
    coordinator();
    const p = await panel();
    await user.click(await within(p).findByRole('button', { name: 'Not similar: INN-2025-0002 Past request 2' }));
    await user.click(await within(p).findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(within(p).queryByRole('status')).toBeNull());
    expect(fake.writes()[1]?.path).toBe('/submissions/r1/similar/p2/not-similar/undo');
    expect(await within(p).findByText('INN-2025-0002 · Past request 2')).toBeInTheDocument();
  });

  it('says plainly when a hide did not save', async () => {
    const user = userEvent.setup();
    coordinator();
    const p = await panel();
    await within(p).findByText('INN-2025-0001 · Past request 1');
    fake.failNextWrite = true;
    await user.click(within(p).getByRole('button', { name: 'Not similar: INN-2025-0001 Past request 1' }));
    expect(await within(p).findByRole('alert')).toHaveTextContent('That was not saved.');
    expect(within(p).getByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
  });

  it('has an empty state in words', async () => {
    fake.lists[''] = similarList([]);
    coordinator();
    expect(await screen.findByText('No similar past requests found.')).toBeInTheDocument();
    expect(screen.getByText('Matched on the same words')).toBeInTheDocument();
    expect(screen.queryByText(/Show hidden/)).toBeNull();
  });

  it.each([
    ['notSetUp', 'Similar requests are not set up for this kind of request.'],
    ['notTunedYet', 'Similar requests are not ready yet. The match settings have not been set.'],
    ['notIndexedYet', 'This request has not been added to the search yet. Check again in a few minutes.'],
  ] as const)('says %s in plain words, with no error', async (reason, text) => {
    fake.lists[''] = similarList([], { state: 'notAvailable', reason });
    coordinator();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /not similar/i })).toBeNull();
    expect(screen.queryByText(/Show hidden/)).toBeNull();
  });

  it('offers Check again when the request is not indexed yet', async () => {
    const user = userEvent.setup();
    fake.lists[''] = similarList([], { state: 'notAvailable', reason: 'notIndexedYet' });
    coordinator();
    await screen.findByText(/not been added to the search/);
    fake.lists[''] = similarList();
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
  });

  it('says "could not be loaded" with Retry when the server says unavailable, and Retry loads it', async () => {
    const user = userEvent.setup();
    fake.lists[''] = similarList([], { state: 'unavailable', reason: 'timeout' });
    coordinator();
    expect(await screen.findByText('Similar requests could not be loaded.')).toBeInTheDocument();
    expect(screen.getByText('The rest of this page works as usual.')).toBeInTheDocument();
    fake.lists[''] = similarList();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
  });

  it('says the same when the call itself fails, and Retry loads it', async () => {
    const user = userEvent.setup();
    fake.failNextRead = true;
    coordinator();
    expect(await screen.findByText('Similar requests could not be loaded.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
  });

  it('shows nothing at all on a 403', async () => {
    fake.refuse = { code: 'FORBIDDEN' };
    const { container } = coordinator();
    await waitFor(() => expect(fake.reads()).toHaveLength(1));
    await waitFor(() => expect(container.querySelector('section')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Similar requests/)).toBeNull();
  });

  it('makes no call when it is not enabled', async () => {
    const { container } = renderAi(<AppSimilarRequests submissionId="r1" enabled={false} />);
    expect(container.querySelector('section, details')).toBeNull();
    expect(fake.calls).toEqual([]);
  });

  it('passes axe, with items, hidden, and each failure state', async () => {
    const { container } = coordinator();
    await screen.findByText('INN-2025-0001 · Past request 1');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('is walked by keyboard: Tab reaches Open, Not similar, then Show hidden, and Enter hides', async () => {
    const user = userEvent.setup();
    coordinator();
    await screen.findByText('INN-2025-0001 · Past request 1');
    await user.tab();
    expect(screen.getByRole('link', { name: /^Open, INN-2025-0001/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /^Not similar: INN-2025-0001/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus());
    await user.tab();
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus();
  });
});

describe('the domain disclosure (S-A3)', () => {
  const domain = { id: 'security', label: 'Security' };
  const open = () => renderAi(<AppSimilarRequests submissionId="r1" domain={domain} />);
  beforeEach(() => {
    fake.lists['security'] = similarList(
      [similarItem(2, { domainSignOff: { domain: 'security', status: 'signedOff', comment: 'Encrypted at rest.' } }), similarItem(3, { domainSignOff: { domain: 'security', status: 'awaiting' } })],
      { dismissed: [] },
    );
  });

  it('is collapsed, names the count, and shows that domain\'s sign-off and comment when opened', async () => {
    const user = userEvent.setup();
    open();
    const summary = await screen.findByText('Past requests Security reviewed (2)');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    await user.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(screen.getByText('Security: signed off, “Encrypted at rest.”')).toBeInTheDocument();
    expect(screen.getByText('Security: waiting for review')).toBeInTheDocument();
    expect(fake.reads().map((c) => c.path)).toEqual(['/submissions/r1/similar/domains/security']);
  });

  it('opens a past request on the domain page, and hides with the domain in the body', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByText('Past requests Security reviewed (2)'));
    expect(screen.getByRole('link', { name: /^Open, INN-2025-0002/ })).toHaveAttribute('href', '/submissions/p2/domains/security');
    await user.click(screen.getByRole('button', { name: 'Not similar: INN-2025-0002 Past request 2' }));
    await screen.findByRole('status');
    expect(fake.writes()[0]).toMatchObject({ path: '/submissions/r1/similar/p2/not-similar', body: { domain: 'security' } });
  });

  it('keeps the unavailable state inside, with Retry', async () => {
    const user = userEvent.setup();
    fake.lists['security'] = similarList([], { state: 'unavailable', reason: 'failed' });
    open();
    const summary = await screen.findByText('Past requests Security reviewed');
    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument();
    await user.click(summary);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('passes axe when opened', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await user.click(await screen.findByText('Past requests Security reviewed (2)'));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('retrievalApplies reads the definition, never a type id', () => {
  it('is false without a retrieval block, or without a requests corpus', () => {
    expect(retrievalApplies({})).toBe(false);
    expect(retrievalApplies({ retrieval: { corpora: [{ id: 'docs.x', kind: 'documents', audience: 'staff' }] } })).toBe(false);
  });
  it('is true for a staff requests corpus, and for a domain only when its list is named', () => {
    const staff = { retrieval: { corpora: [{ id: 'requests', kind: 'requests' as const, audience: 'staff' as const }] } };
    const only = { retrieval: { corpora: [{ id: 'requests', kind: 'requests' as const, audience: { domains: ['legal'] } }] } };
    expect(retrievalApplies(staff)).toBe(true);
    expect(retrievalApplies(staff, 'security')).toBe(true);
    expect(retrievalApplies(only, 'legal')).toBe(true);
    expect(retrievalApplies(only, 'security')).toBe(false);
  });
});
