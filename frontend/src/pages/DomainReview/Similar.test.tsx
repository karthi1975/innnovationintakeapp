import { configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { FakeSimilarApi, similarItem, similarList } from '../../test/fakeSimilarApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeReviewApi;
let similar: FakeSimilarApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  similar = new FakeSimilarApi();
  similar.install();
  similar.lists['security'] = similarList([similarItem(2, { domainSignOff: { domain: 'security', status: 'signedOff', comment: 'Fine with the vendor controls.' } })]);
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  similar.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
};

describe('the "Past requests Security reviewed" disclosure on the domain page', () => {
  it('sits below "Why Security was asked", collapsed, with the domain\'s past sign-off inside', async () => {
    const user = userEvent.setup();
    fake.definition.retrieval = { corpora: [{ id: 'requests', kind: 'requests', audience: 'staff' }] };
    await open();
    const summary = await screen.findByText('Past requests Security reviewed (1)');
    const why = screen.getByRole('region', { name: 'Why Security was asked' });
    expect(why.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary.closest('details')).not.toHaveAttribute('open');
    await user.click(summary);
    expect(screen.getByText('Security: signed off, “Fine with the vendor controls.”')).toBeInTheDocument();
  });

  it('QA 7: with nothing found and nothing hidden it is one muted line, not a "(0)" disclosure', async () => {
    fake.definition.retrieval = { corpora: [{ id: 'requests', kind: 'requests', audience: 'staff' }] };
    similar.lists['security'] = similarList([]);
    await open();
    expect(await screen.findByText('No similar past request that Security reviewed.')).toBeInTheDocument();
    expect(screen.queryByText(/Past requests Security reviewed/)).toBeNull();
    expect(screen.queryByText(/\(0\)/)).toBeNull();
  });

  it('is absent, and makes no call, when the definition has no retrieval corpus', async () => {
    await open();
    expect(screen.queryByText(/Past requests Security reviewed/)).toBeNull();
    expect(similar.calls).toEqual([]);
  });

  it('is absent when the corpus is open only to other domains', async () => {
    fake.definition.retrieval = { corpora: [{ id: 'requests', kind: 'requests', audience: { domains: ['legal'] } }] };
    await open();
    expect(screen.queryByText(/Past requests Security reviewed/)).toBeNull();
    expect(similar.calls).toEqual([]);
  });

  it('shows nothing on a 403', async () => {
    fake.definition.retrieval = { corpora: [{ id: 'requests', kind: 'requests', audience: 'staff' }] };
    similar.refuse = { code: 'FORBIDDEN' };
    await open();
    await waitFor(() => expect(similar.reads()).toHaveLength(1));
    expect(screen.queryByText(/Past requests Security reviewed/)).toBeNull();
  });
});
