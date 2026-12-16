import { configure, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSimilarApi } from '../../test/fakeSimilarApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
let similar: FakeSimilarApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  similar = new FakeSimilarApi();
  similar.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  similar.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  fake.add({ id: 'r1', stage: 'triage' });
  renderApp('/submissions/r1/workspace');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
const allow = (): void => {
  fake.definition.retrieval = { corpora: [{ id: 'requests', kind: 'requests', audience: 'staff' }] };
};

describe('the Similar requests panel on the coordinator workspace', () => {
  it('is shown directly under "Routing" and above "What the submitter said" when the definition has a requests corpus', async () => {
    allow();
    await open();
    const panel = await screen.findByRole('region', { name: 'Similar requests' });
    const said = screen.getByRole('region', { name: 'What the submitter said' });
    expect(panel.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const routing = screen.getByRole('region', { name: /^Routing/ });
    expect(routing.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await within(panel).findByText('INN-2025-0001 · Past request 1')).toBeInTheDocument();
  });

  it('is absent, and makes no call, when the definition has no retrieval corpus', async () => {
    await open();
    expect(screen.queryByRole('region', { name: 'Similar requests' })).toBeNull();
    expect(similar.calls).toEqual([]);
  });

  it('shows nothing, and no error, when the server answers 403', async () => {
    allow();
    similar.refuse = { code: 'FORBIDDEN' };
    await open();
    await waitFor(() => expect(similar.reads()).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Similar requests' })).toBeNull();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
  });

  it('keeps the page working when the panel is unavailable', async () => {
    allow();
    similar.failNextRead = true;
    await open();
    expect(await screen.findByText('Similar requests could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What the submitter said' })).toBeInTheDocument();
  });
});
