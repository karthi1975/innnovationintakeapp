// The coordinator's page when the AI added an IT domain after Send (ARCH ai-routing-adds §8): the marked row with its three-part reason,
// the one status line, and what the screen says when no check ran. Fake API, made-up data.
import type { AiRoutingCheckView, RoutingDomainRow } from '@intake/shared/api/workspace';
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

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const QUOTE = 'the vendor will host it and wants us to accept their terms';
const legalByAi: RoutingDomainRow = {
  domain: 'legal',
  label: 'Legal',
  mode: 'computed',
  pass: 1,
  computed: 'notRouted',
  computedReason: 'Not routed to Legal.',
  routed: true,
  reason: 'Added automatically by AI.',
  missingFacts: [],
  factLabels: [],
  override: {
    routed: true,
    reason: 'Added automatically by AI.',
    by: 'AI assistant',
    source: 'ai',
    ai: {
      jobId: 'j1',
      criterionId: 'legal.agreement',
      criterionShort: 'A new agreement is needed outside an existing service.',
      evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'What problem does this solve?' }],
      inference: 'The vendor terms need a legal read.',
      confidence: 'plain',
    },
  },
};
const check = (state: AiRoutingCheckView['state'], added: AiRoutingCheckView['added'] = []): AiRoutingCheckView => ({ state, at: '2026-12-16T10:00:00.000Z', added });
const open = async (extra: Partial<FakeRecord> = {}, withAi = true) => {
  fake.add({
    id: 'r1',
    stage: 'triage',
    rows: withAi ? [...fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r)), legalByAi] : fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r)),
    confirmation: { state: 'confirmed', by: 'Bea Lin', at: '2026-01-05T09:00:00.000Z', reasons: [] },
    ...extra,
  });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};

describe('a request that needs no confirmation (Part 5)', () => {
  // The approved design drops the line "The requester's answers routed this request. Nobody has to confirm it." with the confirm step: there
  // is nothing to confirm, so nothing says so. What stays true is said in the rows: who added a domain, and why.
  it('asks for no confirmation and says nothing about one', async () => {
    await open({ noConfirmationNeeded: true }, false);
    const panel = await screen.findByRole('region', { name: 'IT domains' });
    expect(within(panel).queryByRole('button', { name: 'Confirm routing' })).toBeNull();
    expect(screen.queryByText(/Nobody has to confirm it/)).toBeNull();
  });

  it('names the domain the AI added in its own row, so nothing about who routed it is lost', async () => {
    await open({ noConfirmationNeeded: true, aiRoutingCheck: check('added', [{ domain: 'legal', label: 'Legal' }]) });
    const panel = await screen.findByRole('region', { name: 'IT domains' });
    expect(within(panel).getByText(/Legal/)).toBeInTheDocument();
    expect(within(panel).getByText(/Added by AI/)).toBeInTheDocument();
  });
});

describe('the routing panel when the AI added a domain', () => {
  it('shows the status line, the marked row and its reason on the page, with no second click to see the reason', async () => {
    const { container } = await open({ aiRoutingCheck: check('added', [{ domain: 'legal', label: 'Legal' }]) });
    const panel = await screen.findByRole('region', { name: 'Routing' });
    expect(within(panel).getByText('AI added Legal after reading the request.')).toBeInTheDocument();
    const row = within(panel).getByText('Legal', { selector: 'span' }).closest('li')!;
    expect(within(row).getByText('Added by AI')).toBeInTheDocument();
    expect(within(row).getByText(`“${QUOTE}” → A new agreement is needed outside an existing service.`)).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Remove Legal…' })).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('while the IT domains review it, says how to take it off and offers no remove', async () => {
    await open({ stage: 'domainReview', canChangeRouting: false, canAddRouting: true, aiRoutingCheck: check('added', [{ domain: 'legal', label: 'Legal' }]) });
    const panel = await screen.findByRole('region', { name: 'Routing' });
    const row = within(panel).getByText('Legal', { selector: 'span' }).closest('li')!;
    expect(within(row).getByText('To take it off, the domain flags it as misrouted.')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it.each([
    ['none', 'AI read the request and added no IT domain.'],
    ['failed', 'AI could not check this request. It is routed by the answers alone.'],
    ['conflict', 'AI could not check this request. It is routed by the answers alone.'],
  ] as const)('says "%s" in words', async (state, words) => {
    await open({ aiRoutingCheck: check(state) }, false);
    const panel = await screen.findByRole('region', { name: 'Routing' });
    expect(within(panel).getByText(words)).toBeInTheDocument();
    expect(within(panel).queryByText('Added by AI')).toBeNull();
  });

  it('shows nothing about the AI when no check ran, or when it was skipped', async () => {
    const { unmount } = await open({}, false);
    const panel = await screen.findByRole('region', { name: 'Routing' });
    expect(within(panel).queryByText(/^AI /)).toBeNull();
    unmount();
    fake.records.clear();
    await open({ aiRoutingCheck: check('skipped') }, false);
    expect(within(await screen.findByRole('region', { name: 'Routing' })).queryByText(/^AI /)).toBeNull();
  });
});
