// The coordinator's panel "Answers the requester kept" in the workspace: shown only when there is a kept check, the words of each line,
// Add <domain> through the routing panel's own dialog (with its reason), Dismiss, the keyboard, and axe. The server is the in-test fake.
import type { KeptCheckView } from '@intake/shared/api/workspace';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { recordBarAssign } from '../../hooks/stepRecord.ts';
import { keptCheckLine } from '../../components/routing/AppKeptChecks.tsx';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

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
const withData: KeptCheckView = {
  questionId: 'fit.data',
  questionLabel: 'Will it use non-public data in a new way?',
  answerLabel: 'No',
  phrase: 'patient',
  quote: 'Nurses cannot see patient schedules when they plan the day.',
  domains: [{ id: 'data', label: 'Data' }],
};
const noDomain: KeptCheckView = { questionId: 'fit.other', questionLabel: 'Is a contract involved?', answerLabel: 'No', phrase: 'contract' };

const open = async (checks: KeptCheckView[] | undefined, extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', stage: 'assessment', ...(checks ? { keptChecks: checks } : {}), ...extra });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const panel = () => screen.getByRole('region', { name: 'The answer and the text disagree' });
const asked = (reason: string) => screen.findByRole('textbox', { name: /Why should .* review it\?/ }).then(async (box) => userEvent.type(box, reason));

describe('Workspace: answers the requester kept', () => {
  it('shows no block when there is no open kept check', async () => {
    await open(undefined);
    expect(screen.queryByRole('region', { name: 'The answer and the text disagree' })).toBeNull();
    expect(screen.queryByText(/kept No when sending/)).toBeNull();
  });

  it('says what was kept, in words, with the sentence the requester wrote', async () => {
    await open([withData]);
    expect(within(panel()).getByRole('heading', { level: 2, name: 'The answer and the text disagree' })).toBeInTheDocument();
    expect(within(panel()).getByText('Will it use non-public data in a new way?: No')).toBeInTheDocument();
    expect(within(panel()).getByText('“Nurses cannot see patient schedules when they plan the day.”')).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Add Data…' })).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Keep No' })).toBeInTheDocument();
  });

  it('names the phrase when the sentence no longer recomputes', async () => {
    await open([noDomain]);
    expect(within(panel()).getByText('mentions “contract”')).toBeInTheDocument();
  });

  it('Add <domain> opens in place, asks for a reason and makes the override; nothing is written before', async () => {
    const user = userEvent.setup();
    await open([withData]);
    await user.click(within(panel()).getByRole('button', { name: 'Add Data…' }));
    expect(writes(/routing/)).toHaveLength(0);
    await asked('The description mentions patient schedules.');
    await user.click(screen.getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/routing\/add/)).toHaveLength(1));
    expect(writes(/routing\/add/)[0]).toMatchObject({ method: 'POST', body: { domains: ['data'], reason: 'The description mentions patient schedules.' } });
  });

  it('Keep writes once, removes the block, and moves focus to the note that says what was done', async () => {
    const user = userEvent.setup();
    await open([withData]);
    await user.click(within(panel()).getByRole('button', { name: 'Keep No' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'The answer and the text disagree' })).toBeNull());
    expect(writes(/kept-checks/)).toHaveLength(1);
    expect(writes(/kept-checks/)[0]).toMatchObject({ method: 'POST', path: expect.stringContaining('/kept-checks/fit.data/dismiss') });
    const said = await screen.findByText('Kept No. The IT domains did not change.');
    // The note takes focus (a step was done, the person is told where they are); it is a part of the page, not a live region.
    await waitFor(() => expect(said.closest('[tabindex="-1"]')).toHaveFocus());
  });

  it('with two checks, keeping one shows the other', async () => {
    const user = userEvent.setup();
    await open([withData, noDomain]);
    expect(within(panel()).getByText('1 more to settle after this.')).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Keep No' }));
    await waitFor(() => expect(within(panel()).queryByText(/non-public data/)).toBeNull());
    expect(within(panel()).getByText(/Is a contract involved\?/)).toBeInTheDocument();
  });

  it('a check with no domain to add offers only Keep (the old "Change the routing" button is gone: the rows are on the same page)', async () => {
    await open([noDomain]);
    expect(within(panel()).getByRole('button', { name: 'Keep No' })).toBeInTheDocument();
    expect(within(panel()).queryByRole('button', { name: /^Add / })).toBeNull();
    expect(within(panel()).queryByRole('button', { name: /^Change the routing/ })).toBeNull();
  });

  it('is reachable and usable by keyboard alone: Add then Keep are in the tab order, Enter on Keep acts', async () => {
    const user = userEvent.setup();
    await open([withData]);
    const keep = () => within(panel()).getByRole('button', { name: 'Keep No' });
    const add = () => within(panel()).getByRole('button', { name: 'Add Data…' });
    // Both are real buttons in the tab order, in reading order: Add, then Keep.
    expect(keep()).not.toHaveAttribute('tabindex', '-1');
    expect(add()).not.toHaveAttribute('tabindex', '-1');
    expect(add().compareDocumentPosition(keep()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => {
      keep().focus();
      expect(keep()).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
  });

  it('offers no routing change when the routing cannot be changed now, but still lets the coordinator keep', async () => {
    await open([withData], { canChangeRouting: false });
    expect(within(panel()).queryByRole('button', { name: /^Add Data/ })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Keep No' })).toBeInTheDocument();
  });

  it('the forward step waits for it, and Keep is still possible in every stage (the server never refuses to close a check)', async () => {
    const user = userEvent.setup();
    await open([withData], { stage: 'assessment' });
    expect(screen.getByRole('button', { name: 'Send to domain review' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: /^Request more information/ })).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: /^Disqualify/ })).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(within(panel()).getByRole('button', { name: 'Keep No' }));
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
  });

  it('the meaning is in words, not colour, and it passes axe', async () => {
    const { container } = await open([withData, noDomain]);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('keptCheckLine punctuation', () => {
  const base = { questionId: 'q', questionLabel: 'Q?', answerLabel: 'No', phrase: 'p' };
  it.each([
    ['It uses AI', 'It uses AI”.'],
    ['It uses AI.', 'It uses AI.”'],
    ['Does it use AI?', 'Does it use AI?”'],
    ['It uses AI!', 'It uses AI!”'],
  ])('quote %s', (quote, tail) => {
    expect(keptCheckLine({ ...base, quote })).toMatch(new RegExp(`${tail.replace(/[.?!]/g, '\\$&')}$`));
  });
});

describe('the command bar assign, then Keep No, then a step', () => {
  it('gives no false "someone else changed it": the page follows its own two steps in turn', async () => {
    const user = userEvent.setup();
    await open([withData], { stage: 'assessment' });
    fake.externalEdit('r1'); // stands for the bar's own assign: one version further
    recordBarAssign('r1', (fake as unknown as { must: (id: string) => { version: number } }).must('r1').version);
    await user.click(within(panel()).getByRole('button', { name: 'Keep No' }));
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(screen.getByRole('textbox', { name: /Your message to/ }), 'Which unit would use it?');
    await user.click(screen.getByRole('button', { name: /^Request more information$/ }));
    await waitFor(() => expect(writes(/transitions/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });
});
