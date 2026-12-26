/** Send when the answer is lost (S43): the page says it cannot tell, sends nothing twice, and Reload settles it. */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
let undo: () => void = () => undefined;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  undo();
  undo = () => undefined;
  onlineManager.setOnline(true);
  fake.uninstall();
});

const LOST = 'We could not tell whether it was sent.';
const CHANGED = /Someone else changed this request/;
const sends = () => fake.calls.filter((c) => c.path.endsWith('/transitions')).length;
const lose = (taken: boolean) => (undo = loseNextWrite(taken));
const reload = () => screen.findByRole('button', { name: 'Reload' });

const IT_ANSWERS = {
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
} as const;

/** The two kinds of request that use this form: one that names its parts, one with the step bar. */
const KINDS = [
  {
    kind: 'an IT request',
    send: 'Send to 3 IT domains',
    start: () => {
      fake.def = IT_REQUEST_DEFINITION;
      fake.addDraft({ ...IT_ANSWERS } as never, 'd1');
    },
  },
  { kind: 'an Innovation request', send: 'Send to the intake team', start: () => void fake.addDraft(COMPLETE_ROUND1, 'd1') },
];

describe.each(KINDS)('Send with a lost answer: $kind', ({ send, start }) => {
  const open = async () => {
    start();
    const app = renderApp('/submissions/d1/review');
    const button = await screen.findByRole('button', { name: send });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'));
    return { ...app, button, user: userEvent.setup() };
  };

  it('it was sent: the page says it cannot tell, and Reload goes to the Sent page', async () => {
    const { user, button, router, container } = await open();
    lose(true);
    await user.click(button);
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect(screen.queryByText('Your request was not sent.')).toBeNull();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    await user.click(await reload());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/d1/sent');
    expect(sends()).toBe(1);
  });

  it('while it is not known: Send is unavailable with a short reason that leads to the notice, and Reload is the one strong button', async () => {
    const { user, button, container } = await open();
    lose(false);
    await user.click(button);
    await screen.findByText(LOST);
    const now = () => screen.getByRole('button', { name: send });
    expect(now()).toHaveAttribute('aria-disabled', 'true');
    expect(now()).toHaveAccessibleDescription('First, press Reload.');
    const strong = Array.from(container.querySelectorAll('main [data-variant="primary"]')).filter((b) => b.getAttribute('aria-disabled') !== 'true');
    expect(strong.map((b) => b.textContent)).toEqual(['Reload']);
    await user.click(screen.getByRole('button', { name: 'First, press Reload.' }));
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent(LOST);
    await user.click(await reload());
    await waitFor(() => expect(now()).not.toHaveAttribute('aria-disabled', 'true'));
    expect(screen.queryByText('First, press Reload.')).toBeNull();
  });

  it('it was not sent: Reload stays, keeps the answers, and Send works again', async () => {
    const { user, button } = await open();
    lose(false);
    await user.click(button);
    await user.click(await reload());
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(sends()).toBe(0);
    expect(screen.queryByText(CHANGED)).toBeNull();
    await user.click(screen.getByRole('button', { name: send }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(sends()).toBe(1);
  });

  it('the read fails: the notice stays, and Reload can be pressed again', async () => {
    const { user, button } = await open();
    lose(true);
    await user.click(button);
    fake.failDetailReads = true;
    await user.click(await reload());
    expect(await screen.findByText(/The page could not be read yet/)).toBeInTheDocument();
    expect(screen.getByText(LOST)).toBeInTheDocument();
    fake.failDetailReads = false;
    await user.click(await reload());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(sends()).toBe(1);
  });

  it('offline: nothing leaves the page, it says so, and Send works when the connection is back', async () => {
    const { user, button } = await open();
    act(() => onlineManager.setOnline(false));
    await user.click(button);
    expect(await screen.findByText('You are offline, so nothing was sent.')).toBeInTheDocument();
    expect(sends()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    act(() => onlineManager.setOnline(true));
    await user.click(screen.getByRole('button', { name: send }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('pressed twice, and pressed again while it cannot tell: one send, never a second', async () => {
    const { user, button } = await open();
    lose(true);
    await user.dblClick(button);
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: send }));
    expect(screen.getByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect(sends()).toBe(1);
  });

  it('pressed twice with a good connection: one send', async () => {
    const { user, button } = await open();
    await user.dblClick(button);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(sends()).toBe(1);
  });
});

describe('"Someone else changed this request." only when that is true', () => {
  const open = async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/review');
    return { user: userEvent.setup(), button: await screen.findByRole('button', { name: 'Send to the intake team' }) };
  };

  it('an answer was changed elsewhere: says so, shows the new answer, sends nothing until Send is pressed again', async () => {
    const { user, button } = await open();
    fake.externalEdit('d1', { 'basics.title': 'A title from somebody else' });
    await user.click(button);
    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
    expect((await screen.findAllByText('A title from somebody else')).length).toBeGreaterThan(0);
    expect(fake.submissions.get('d1')!.stage).toBe('draft');
    await user.click(screen.getByRole('button', { name: 'Send to the intake team' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('only the version moved: the request is sent, with no such words', async () => {
    const { user, button } = await open();
    fake.externalEdit('d1', {});
    await user.click(button);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('it was sent from another tab: goes to the Sent page', async () => {
    const { user, button } = await open();
    Object.assign(fake.submissions.get('d1')!, { stage: 'triage', version: 9, reference: 'INN-2026-0001' });
    await user.click(button);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('a lost answer that was not taken, and an answer changed meanwhile: Reload says so before anything is sent', async () => {
    const { user, button } = await open();
    lose(false);
    await user.click(button);
    fake.externalEdit('d1', { 'basics.title': 'A title from somebody else' });
    await user.click(await reload());
    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
    expect((await screen.findAllByText('A title from somebody else')).length).toBeGreaterThan(0);
  });
});
