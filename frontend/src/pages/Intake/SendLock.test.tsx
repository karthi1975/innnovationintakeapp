/** From the press of Send until it is known what happened, nothing on the form can be changed (Y2); a doubt from a save does not do that. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  fake.uninstall();
});

const LOST = 'We could not tell whether it was sent.';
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
const reload = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Reload' }));

describe('an Innovation request', () => {
  const lost = async (taken: boolean) => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const app = renderApp('/submissions/d1/review');
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Send to the intake team' });
    undo = loseNextWrite(taken);
    await user.click(button);
    await screen.findByText(LOST);
    return { ...app, user };
  };
  it('it was sent: a box on another step is read-only, and Reload always goes to the receipt', async () => {
    const { user, router } = await lost(true);
    await act(() => router.navigate('/submissions/d1/review?step=1'));
    const title = await screen.findByRole('textbox', { name: /name|title/i });
    expect(title).toHaveAttribute('readonly');
    expect(title).toBeEnabled();
    await user.type(title, ' and more');
    expect(title).toHaveValue(COMPLETE_ROUND1['basics.title'] as string);
    expect(title).toHaveFocus();
    await reload(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('it was not sent: Reload opens the boxes again', async () => {
    const { user, router } = await lost(false);
    await act(() => router.navigate('/submissions/d1/review?step=1'));
    const title = await screen.findByRole('textbox', { name: /name|title/i });
    await reload(user);
    await waitFor(() => expect(title).not.toHaveAttribute('readonly'));
    await user.type(title, ' 2');
    expect(title).toHaveValue(`${COMPLETE_ROUND1['basics.title'] as string} 2`);
  });
});

describe('an IT request, on the check page', () => {
  const open = async () => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.addDraft({ ...IT_ANSWERS } as never, 'd1');
    renderApp('/submissions/d1/review');
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'Send to 3 IT domains' });
    return user;
  };

  it('an answer opened in place cannot be changed, Undo does nothing, and both work again when it was not sent', async () => {
    const user = await open();
    await user.click(screen.getAllByRole('button', { name: /Change it$/ })[0]!);
    const group = await screen.findByRole('radiogroup');
    const pick = (n: string) => within(screen.getByRole('radiogroup')).getByRole('radio', { name: n });
    expect(group).not.toHaveAttribute('aria-readonly');
    await user.click(pick('No'));
    await waitFor(() => expect(pick('No')).toBeChecked());
    await user.click(pick('Unsure'));
    await waitFor(() => expect(fake.patches().length).toBeGreaterThan(0));
    const send = screen.getByRole('button', { name: /^Send/ });
    await waitFor(() => expect(send).not.toHaveAttribute('aria-disabled', 'true'));
    const chosen = () =>
      within(screen.getByRole('radiogroup'))
        .getAllByRole('radio')
        .find((r) => (r as HTMLInputElement).checked)
        ?.getAttribute('value');
    const before = chosen();
    await waitFor(() => expect(screen.queryByText(/Saving/)).toBeNull());
    undo = loseNextWrite(false);
    await user.click(send);
    await screen.findByText(LOST);
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-readonly', 'true');
    await user.click(pick('Yes'));
    expect(chosen()).toBe(before);
    const back = screen.getByRole('button', { name: 'Undo' });
    expect(back).toHaveAttribute('aria-disabled', 'true');
    await user.click(back);
    expect(chosen()).toBe(before);
    await reload(user);
    await waitFor(() => expect(screen.getByRole('radiogroup')).not.toHaveAttribute('aria-readonly'));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(chosen()).not.toBe(before));
  });
});

describe('the receipt opened while a question is open', () => {
  it('claims no reply: it names who asks and leads to the question', async () => {
    fake.add({
      id: 'm1',
      stage: 'moreInfo',
      reference: 'INN-2026-0004',
      answers: COMPLETE_ROUND1,
      infoRequest: { message: 'Which units?', askedQuestionIds: [], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' },
    });
    renderApp('/submissions/m1/sent');
    expect(await screen.findByText('Ana Shah has a question for you.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /were sent|was sent/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Answer it' })).toHaveAttribute('href', '/submissions/m1/respond');
  });
});
