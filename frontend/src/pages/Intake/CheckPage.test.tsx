/** The check page of an IT request (ARCH-all-screens, screen 6; S28): where it goes and what is missing in place, the other answers beside it. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  vi.unstubAllGlobals();
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const READY = {
  'basics.title': 'Faster badge printing',
  'strat.problem': 'New staff wait days for a badge.',
  'basics.beneficiaries': 'New staff and the badge office.',
  'basics.expectedOutcome': 'Badges ready on the first day.',
  'basics.successMeasure': 'Share of badges ready on day one.',
  'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'unsure',
  'route.safety': 'no',
  'route.effort': 'le80',
};
const without = (...ids: string[]) => Object.fromEntries(Object.entries(READY).filter(([id]) => !ids.includes(id)));
const open = async (answers: Record<string, unknown> = READY) => {
  fake.def = IT_REQUEST_DEFINITION;
  fake.addDraft(answers as never, 'it1');
  const app = renderApp('/submissions/it1/review');
  await screen.findByRole('heading', { level: 1, name: 'Check and send' });
  return { ...app, user: userEvent.setup() };
};
const others = () => screen.getByRole('region', { name: 'Your other answers' });
const missing = () => screen.getByRole('group', { name: 'What is missing' });
const send = () => screen.getByRole('button', { name: /^(Send|Answer \d+ check)/ });

describe('the check page of an IT request', () => {
  it('the files stand in the column of the other answers, after them', async () => {
    await open();
    const files = screen.getByText(/^Files \(0\)/);
    expect(others().parentElement).toContainElement(files);
    expect(others()).not.toContainElement(files);
  });

  it('ready: where it goes with its answers, the other answers by part with short names, one red button that names the number', async () => {
    const { container } = await open();
    expect(within(screen.getByRole('navigation', { name: 'Parts of your request' })).getByRole('button', { name: /^Check and send/ })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('heading', { level: 2, name: 'Where it goes' })).toBeInTheDocument();
    expect(
      within(others())
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toContain('Outcome');
    expect(within(others()).getByText('Badges ready on the first day.')).toBeInTheDocument();
    // The full question is not repeated here; its short name is.
    expect(within(others()).queryByText(/How will you know the project is successful/)).toBeNull();
    expect(screen.queryByRole('group', { name: 'What is missing' })).toBeNull();
    expect(send()).toHaveTextContent('Send to 3 IT domains');
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
    expect(container.querySelectorAll('main [data-variant="primary"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish later' })).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('says that each works at the same time only when there are two or more', async () => {
    const { unmount } = await open();
    expect(screen.getByText(/needs review by 3 IT domains\. Each one works on its part at the same time\.$/)).toBeInTheDocument();
    unmount();
    fake.submissions.clear();
    await open({ ...READY, 'route.existingService': 'no', 'route.universityHosted': 'no', 'route.nonPublicData': 'no', 'basics.involvesPHI': undefined, 'route.usesAI': 'no' });
    expect(screen.getByText(/needs review by 1 IT domain\.$/)).toBeInTheDocument();
  });

  it('an answer that stands under a domain is not repeated among the others', async () => {
    await open();
    expect(screen.getByRole('button', { name: /^Artificial intelligence: Unsure\. Change it/ })).toBeInTheDocument();
    expect(within(others()).queryByText('Artificial intelligence')).toBeNull();
  });

  it('Change on a part goes to its step, and Continue comes straight back', async () => {
    const { user } = await open();
    await user.click(within(others()).getByRole('button', { name: 'Change: Outcome' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Outcome' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Who will use or benefit/ })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Back to check your answers' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Check and send' })).toHaveFocus();
  });

  it('one answer missing: said calmly with the question in place; it stays while it is typed, and then Send works', async () => {
    const { user, container } = await open(without('basics.expectedOutcome'));
    expect(screen.queryByRole('group', { name: 'There is a problem' })).toBeNull();
    expect(within(missing()).getByRole('status')).toHaveTextContent('1 question still needs an answer.');
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(send()).toHaveAccessibleDescription('First, answer what is missing.');
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'First, answer what is missing.' }));
    expect(missing()).toHaveFocus();
    await user.type(within(missing()).getByRole('textbox', { name: /What outcome do you expect/ }), 'Badges on day one');
    expect(within(missing()).getByRole('textbox')).toHaveValue('Badges on day one');
    expect(within(missing()).getByRole('status')).toHaveTextContent('Nothing is missing now.');
    expect(within(others()).queryByText('Badges on day one')).toBeNull(); // it stands here, so not twice
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(send());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(fake.submissions.get('it1')?.answers['basics.expectedOutcome']).toBe('Badges on day one');
  });

  it('several missing: each is a link to its step, by its short name', async () => {
    const { user } = await open(without('basics.expectedOutcome', 'basics.successMeasure'));
    expect(within(missing()).getByRole('status')).toHaveTextContent('2 questions still need an answer.');
    const links = within(missing()).getAllByRole('button');
    expect(links).toHaveLength(2);
    await user.click(links[1]!);
    expect(await screen.findByRole('textbox', { name: /How will you know/ })).toHaveFocus();
  });

  it('an answer changed in place: says what joins, the button counts it, Undo brings it back, and it is saved', async () => {
    const { user } = await open(without('basics.involvesPHI'));
    // A missing answer that decides a domain: answered in place it is one change with Undo.
    await user.click(within(missing()).getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: /^Artificial intelligence: Unsure/ }));
    await user.click(within(screen.getByRole('group', { name: /^Change your answer/ })).getByRole('radio', { name: 'No' }));
    expect(screen.getAllByText(/No longer AI/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(send()).toHaveTextContent(/^Send to \d IT domains?$/);
    await waitFor(() => expect(fake.submissions.get('it1')?.answers['route.usesAI']).toBe('no'));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.submissions.get('it1')?.answers['route.usesAI']).toBe('unsure'));
  });

  it('a question a change opens is said once, not in both places', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: /^Artificial intelligence: Unsure/ }));
    await user.click(within(screen.getByRole('group', { name: /^Change your answer/ })).getByRole('radio', { name: 'Yes' }));
    expect(screen.getAllByRole('textbox', { name: /What would the AI do/ })).toHaveLength(1);
    expect(screen.queryByRole('group', { name: 'What is missing' })).toBeNull();
    expect(send()).toHaveAccessibleDescription('First, answer what is missing.');
  });

  it('a check without an answer holds Send with one short reason', async () => {
    const { user } = await open({ ...READY, 'route.usesAI': 'no', 'strat.problem': 'The vendor says it uses machine learning to rank results.' });
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(send()).toHaveAccessibleDescription('First, check the answer above.');
    await user.click(screen.getByRole('button', { name: /^No is right for/ }));
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('on a phone the other answers are in a closed fold', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { container } = await open();
    const fold = Array.from(container.querySelectorAll('details')).find((d) => d.textContent?.startsWith('Your other answers'));
    expect(fold).toBeDefined();
    expect(fold).not.toHaveAttribute('open');
  });
});
