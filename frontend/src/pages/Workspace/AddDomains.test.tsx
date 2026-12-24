// D-77: "Add IT domains…" (one dialog, several domains, one reason) replaces one "Add <Domain>…" button per domain, and the coordinator
// may add (never remove) while the IT domains review the request. The server is the in-test fake.
import type { KeptCheckView, RoutingDomainRow } from '@intake/shared/api/workspace';
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
const notRouted = (domain: string, label: string): RoutingDomainRow =>
  ({
    domain,
    label,
    mode: 'computed',
    pass: 1,
    computed: 'notRouted',
    computedReason: `Not routed to ${label}: nothing in the answers points to it.`,
    routed: false,
    reason: `Not routed to ${label}: nothing in the answers points to it.`,
    missingFacts: [],
    factLabels: [],
  }) as RoutingDomainRow;
/** Security and Project Management routed; Innovation decided by hand (not routed); Data, Legal and AI not routed. */
const rows = (fakeApi: FakeWorkspaceApi): RoutingDomainRow[] => [
  ...fakeApi.sampleRows().map((r) => (r.domain === 'data' ? notRouted('data', 'Data') : r.domain === 'innovation' ? { ...r, routed: false, reason: 'You decided not to route it.' } : r)),
  notRouted('legal', 'Legal'),
  notRouted('ai', 'AI'),
];
const open = async (extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', stage: 'triage', rows: rows(fake), confirmation: { state: 'confirmed', by: 'Bea Lin', at: '2026-01-05T09:00:00.000Z', reasons: [] }, ...extra });
  const app = renderApp('/submissions/r1/workspace', { keepFocusTools: true });
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const routing = () => screen.getByRole('region', { name: 'Routing' });

describe('the routing panel: one button and a short list instead of one button per domain', () => {
  it('shows "Add IT domains…" once, no "Add <Domain>…" button, and the not-routed domains with why in a closed list', async () => {
    await open();
    const panel = within(routing());
    expect(panel.getAllByRole('button', { name: 'Add IT domains…' })).toHaveLength(1);
    expect(panel.queryAllByRole('button', { name: /^Add [A-Z][A-Za-z ]+…$/ }).filter((b) => b.textContent !== 'Add IT domains…')).toHaveLength(0);
    const list = panel.getByText('Not routed (4)').closest('details')!;
    expect(list).not.toHaveAttribute('open');
    const expected: [string, string][] = [
      ['Data', 'Not routed to Data: nothing in the answers points to it.'],
      ['Legal', 'Not routed to Legal: nothing in the answers points to it.'],
      ['AI', 'Not routed to AI: nothing in the answers points to it.'],
      ['Innovation', 'You decided not to route it.'],
    ];
    for (const [name, why] of expected) {
      const item = within(list).getByText(name).closest('li')!;
      expect(within(item).getByText(why)).toBeInTheDocument();
    }
    // The routed ones keep their own row and their Remove control.
    expect(panel.getByRole('button', { name: 'Remove Security…' })).toBeInTheDocument();
  });

  it('adds several domains with ONE reason in ONE request; nothing is written before the confirm', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(routing()).getByRole('button', { name: 'Add IT domains…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Add IT domains: INN-2026-0001', { exact: false })).toBeInTheDocument();
    // Each domain is a checkbox with the reason it was not routed beside it (recognition).
    for (const name of ['Data', 'Legal', 'AI', 'Innovation']) expect(within(dialog).getByRole('checkbox', { name })).not.toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Legal' })).toHaveAccessibleDescription('Not routed to Legal: nothing in the answers points to it.');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Data' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'AI' }));
    expect(within(dialog).getByRole('button', { name: 'Add 2 IT domains' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /Why should these IT domains review it/ }), 'Both are in the request text.');
    expect(writes(/routing/)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Add 2 IT domains' }));
    await waitFor(() => expect(writes(/routing\/add/)).toHaveLength(1));
    expect(writes(/routing/)).toHaveLength(1);
    expect(writes(/routing\/add/)[0]).toMatchObject({ method: 'POST', body: { domains: ['data', 'ai'], reason: 'Both are in the request text.' } });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    // The panel now lists them as routed and the list of not routed shrinks.
    expect(within(routing()).getByText('Not routed (2)')).toBeInTheDocument();
    expect(within(routing()).getByRole('button', { name: 'Remove Data…' })).toBeInTheDocument();
  });

  it('says what is missing beside the box: no domain chosen, no reason; and a refusal from the server stays in the dialog', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(routing()).getByRole('button', { name: 'Add IT domains…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add IT domains' }));
    expect(await within(dialog).findByText('Choose at least one IT domain to add.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Legal' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add Legal' }));
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(writes(/routing/)).toHaveLength(0);
    fake.externalEdit('r1');
    await user.type(within(dialog).getByRole('textbox'), 'Because.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Legal' }));
    expect(await within(dialog).findByText(/This request changed/)).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('keyboard: focus is in the dialog, Escape cancels without writing, focus returns to the button; axe passes with the dialog open', async () => {
    const user = userEvent.setup();
    await open();
    const button = within(routing()).getByRole('button', { name: 'Add IT domains…' });
    button.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBeInTheDocument();
    // Fluent traps focus with Tabster, which does not run in jsdom: focus is placed by hand, as in the other keyboard walks.
    const first = within(dialog).getByRole('checkbox', { name: 'Data' });
    first.focus();
    await user.keyboard(' ');
    expect(first).toBeChecked();
    expect(await axe(document.body, noContrast)).toHaveNoViolations();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(writes(/routing/)).toHaveLength(0);
    await waitFor(() => expect(button).toHaveFocus());
  });
});

describe('while the IT domains review the request: add only', () => {
  const kept: KeptCheckView = {
    questionId: 'fit.data',
    questionLabel: 'Will it use non-public data in a new way?',
    answerLabel: 'No',
    phrase: 'patient',
    quote: 'Nurses cannot see patient schedules when they plan the day.',
    domains: [{ id: 'data', label: 'Data' }],
  };
  const reviewing = { stage: 'domainReview', canChangeRouting: false, canAddRouting: true } satisfies Partial<FakeRecord>;

  it('shows "Add IT domains…" and no remove control, and says in words why', async () => {
    await open(reviewing);
    const panel = within(routing());
    expect(panel.getByRole('button', { name: 'Add IT domains…' })).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /^Remove / })).toBeNull();
    expect(panel.queryByRole('button', { name: /^(Route to|Do not route to) / })).toBeNull();
    expect(panel.getByText(/you can add an IT domain, but not take one off/)).toBeInTheDocument();
    expect(panel.queryByText(/domainReview/)).toBeNull();
  });

  it('adds a domain in that stage: one request, and the dialog says each review opens at once', async () => {
    const user = userEvent.setup();
    await open(reviewing);
    await user.click(within(routing()).getByRole('button', { name: 'Add IT domains…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Each review opens at once. Domains that already signed off are not affected./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Legal' }));
    await user.type(within(dialog).getByRole('textbox'), 'A contract is mentioned.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Legal' }));
    await waitFor(() => expect(writes(/routing\/add/)).toHaveLength(1));
    expect(writes(/routing\/add/)[0]?.body).toMatchObject({ domains: ['legal'], reason: 'A contract is mentioned.' });
  });

  it('the kept check\'s "Add Data…" works here too: the same step in place, and it closes that check in the same act', async () => {
    const user = userEvent.setup();
    await open({ ...reviewing, keptChecks: [kept] });
    const check = screen.getByRole('region', { name: 'The answer and the text disagree' });
    await user.click(within(check).getByRole('button', { name: 'Add Data…' }));
    // The step opens in place (no dialog, no tick box): the reason asks about the domain the check offered.
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it\?/ }), 'The description mentions patient schedules.');
    await user.click(screen.getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
    expect(writes(/routing\/add/)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'The answer and the text disagree' })).toBeNull());
    expect(await screen.findByText('Added Data. This check is closed.')).toBeInTheDocument();
  });

  it("QA 2: Escape on the dialog opened from a kept check gives focus back to that check's button, not the panel's", async () => {
    const user = userEvent.setup();
    await open({ ...reviewing, keptChecks: [kept] });
    const check = screen.getByRole('region', { name: 'The answer and the text disagree' });
    await user.click(within(check).getByRole('button', { name: 'Add Data…' }));
    const box = await screen.findByRole('textbox', { name: /Why should Data review it\?/ });
    await user.click(box);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Why should Data review it\?/ })).toBeNull());
    const opener = within(screen.getByRole('region', { name: 'The answer and the text disagree' })).getByRole('button', { name: 'Add Data…' });
    await waitFor(() => expect(opener).toHaveFocus());
    expect(within(routing()).getByRole('button', { name: 'Add IT domains…' })).not.toHaveFocus();
  });

  it('where the person may not add, there is no add control at all', async () => {
    await open({ stage: 'governance', canChangeRouting: false, canAddRouting: false });
    expect(within(routing()).queryByRole('button', { name: 'Add IT domains…' })).toBeNull();
  });
});
