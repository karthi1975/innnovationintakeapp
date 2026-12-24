// D-77 (closes O-14): a view nobody has answered and nobody can fill in now is not a disclosure; one muted line names it.
// A view the coordinator CAN fill in stays a normal section. The server is the in-test fake.
import { configure, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async (extra: Partial<FakeRecord>) => {
  fake.add({ id: 'r1', ...extra });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const panel = () => screen.getByRole('region', { name: 'Answers so far' });

describe('Answers so far: empty sections are named in one line, not shown as disclosures', () => {
  it('shows the section that has answers, and one muted line naming the ones that have nothing', async () => {
    await open({
      stage: 'domainReview',
      canChangeRouting: false,
      answers: { 'basics.title': 'Bedside discharge checklist', 'strat.problem': 'Nurses re-enter steps.', 'fit.value': 'Saves nurse time.' },
    });
    expect(within(panel()).getByText('Round 2: qualify')).toBeInTheDocument();
    expect(within(panel()).getByText('Saves nurse time.')).toBeInTheDocument();
    expect(within(panel()).getByText('Nothing yet in: Round 3: assess.')).toBeInTheDocument();
    expect(within(panel()).queryByText('Round 3: assess')).toBeNull();
    expect(within(panel()).queryByText(/Nothing was answered here/)).toBeNull();
  });

  it('draws nothing when no section has an answer (the approved design leaves the empty card and its line out), and shows no "(0)"', async () => {
    const { container } = await open({ stage: 'domainReview', canChangeRouting: false });
    expect(screen.queryByRole('region', { name: 'Answers so far' })).toBeNull();
    expect(screen.queryByText(/Nothing yet in:/)).toBeNull();
    expect(screen.queryByText(/\(0\)/)).toBeNull();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('a section the coordinator can fill in now stays a normal section (the form), and is not named as empty', async () => {
    await open({ stage: 'assessment' });
    expect(screen.queryByRole('region', { name: 'Answers so far' })).toBeNull();
    expect(screen.queryByText(/Nothing yet in:/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Round 2: qualify' })).toBeInTheDocument();
  });
});
