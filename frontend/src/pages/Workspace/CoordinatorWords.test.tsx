// QA round 4 (G1, G3, G4, G5, G7 to G10): the words of every step live in one store above the page; nothing is sent while a step has words.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const open = async (extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', ...extra });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const foot = () => screen.getByRole('group', { name: 'Next step' });
const REFUSED = 'Send or cancel the open step first. What you wrote in it is kept.';
const reopen = { transitionId: 'reopen', label: 'Reopen', allowed: true, reasons: [], reason: 'required' as const };
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const assessment = (extra: Partial<FakeRecord> = {}) => open({ stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, ...extra });
const message = () => within(foot()).getByRole('textbox', { name: /Your message to/ });

describe('G1: nothing is sent while a step has words in it', () => {
  it('Assign to me is refused, nothing is written, and the words stay; with no words the open step just closes and it is done', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    // no words: the open step closes and the assign goes through
    await waitFor(() => expect(writes(/assign/)).toHaveLength(1));
    expect(screen.queryByRole('textbox', { name: /Your message to/ })).toBeNull();
  });

  it('Assign to me with words typed: refused, not sent', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'Which unit would use it?');
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(writes(/assign/)).toHaveLength(0);
    expect(message()).toHaveValue('Which unit would use it?');
  });

  it('the strong button (Send to domain review) is refused while a removal has words in it, and sends nothing', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Remove Security…' }));
    await user.type(screen.getByRole('textbox', { name: /not review it/ }), 'Not hosted here.');
    expect(screen.getByRole('textbox', { name: /not review it/ })).toHaveValue('Not hosted here.');
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(writes(/transitions/)).toHaveLength(0);
    expect(writes(/routing/)).toHaveLength(0);
  });

  it('with the removal open and empty, the strong button closes it and sends', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Remove Security…' }));
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
  });
});

describe('G3 and G4: a 409 keeps every word, and Reload brings the open step back with them', () => {
  it('the foot step: all of it returns after Reload, also words added after a first failure', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'First part. ');
    fake.externalEdit('r1');
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await user.type(message(), 'Second part.');
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(message()).toHaveValue('First part. Second part.'));
    expect(writes(/transitions/)).toHaveLength(1);
  });

  it('words typed in a step are there after Reload even when the step itself never failed (the press was another one)', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'A long message.');
    fake.externalEdit('r1');
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(message()).toHaveValue('A long message.'));
  });

  it('a step in Details: Reload is inside the box and Details opens again on that step with the words', async () => {
    const user = userEvent.setup();
    await assessment({ extraActions: [reopen] });
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    await user.click(within(dialog).getByRole('button', { name: 'Reopen…' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Why is it being reopened/ }), 'A colleague asked.');
    fake.externalEdit('r1');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Reload' }));
    const again = await screen.findByRole('dialog', { name: 'Details' });
    expect(await within(again).findByRole('textbox', { name: /Why is it being reopened/ })).toHaveValue('A colleague asked.');
  });

  it('a step that cannot open any more: its words are shown to copy', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'Words for nobody.');
    // the colleague moves it on: the step is gone after the page reads again
    fake.externalEdit('r1');
    fake.records.get('r1')!.stage = 'domainReview';
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByRole('textbox', { name: 'Your words' })).toHaveValue('Words for nobody.');
  });
});

describe('G8: with words typed in the page, a step in Details says why it is refused inside the box', () => {
  it('says it in the box', async () => {
    const user = userEvent.setup();
    await assessment({ extraActions: [reopen] });
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'Typed.');
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    await user.click(within(dialog).getByRole('button', { name: 'Reopen…' }));
    expect(within(dialog).getByText('Close Details, then send or cancel the open step.')).toBeInTheDocument();
  });
});

describe('G7: the refusal is brought into view', () => {
  it('scrolls the sentence into view each time it is said', async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'Typed.');
    scroll.mockClear();
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    await screen.findByText(REFUSED);
    expect(scroll).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  });
});

describe('G9: a closed request has nothing left to settle', () => {
  it('a disqualified request does not ask about a kept answer', async () => {
    const kept = {
      questionId: 'fit.data',
      questionLabel: 'Will it use non-public data in a new way?',
      answerLabel: 'No',
      phrase: 'patient',
      quote: 'Nurses cannot see patient schedules.',
      domains: [{ id: 'data', label: 'Data' }],
    };
    await open({ stage: 'disqualified', keptChecks: [kept] as never });
    expect(screen.queryByText('The answer and the text disagree')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep No' })).toBeNull();
  });
});

describe('G10: after Assign to me the cursor stays on the page line', () => {
  it('the cursor goes to the new "Assigned to you"', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    expect(await screen.findByText('Assigned to you')).toHaveFocus();
  });
});

describe('another domain or another way is another step (round 5, point 1)', () => {
  it('with words in "Remove Security…", pressing Remove on another domain is refused and Security\'s box stays open', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Remove Security…' }));
    await user.type(screen.getByRole('textbox', { name: /Why should Security not review it/ }), 'Not hosted here.');
    await user.click(screen.getByRole('button', { name: 'Remove Project Management…' }));
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Why should Security not review it/ })).toHaveValue('Not hosted here.');
    expect(screen.queryByRole('textbox', { name: /Why should Project Management not review it/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    expect(writes(/transitions/)).toHaveLength(0);
  });

  it('with the first domain taken out of the add choice, its words are not lost unseen: sending is refused', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(screen.getByRole('textbox', { name: /Why should Data review it/ }), 'For Data.');
    await user.click(screen.getByRole('button', { name: 'Innovation' }));
    await user.click(screen.getByRole('button', { name: 'Data' }));
    expect(screen.getByRole('textbox', { name: /Why should Innovation review it/ })).toHaveValue('');
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    // no step holds it now: the sentence points to the line of the words left behind (QA round 6)
    expect(await screen.findByText('Open or delete the words above first. Nothing was sent.')).toBeInTheDocument();
    expect(screen.getByText('Your reason for adding Data is not sent.')).toBeInTheDocument();
    expect(writes(/transitions/)).toHaveLength(0);
  });
});

describe('G4c: words added while Reload is slow', () => {
  it('are all there after it', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(message(), 'Before. ');
    fake.externalEdit('r1');
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    const reload = await screen.findByRole('button', { name: 'Reload' });
    let release = (): void => undefined;
    fake.hold = new Promise<void>((r) => (release = r));
    await user.click(reload);
    await user.type(message(), 'Added while it loads.');
    release();
    fake.hold = null;
    await waitFor(() => expect(message()).toHaveValue('Before. Added while it loads.'));
    expect(writes(/transitions/)).toHaveLength(1);
  });
});
