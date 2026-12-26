import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LintIssue } from '@intake/shared/lint/index';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const issue = (n: number): LintIssue => ({
  rule: 'unknown-fact',
  severity: 'warning',
  path: `questions.${n}`,
  message: `Warning ${n} about "thing ${n}".`,
  entity: { kind: 'question', id: `q.${n}` },
});

async function reword(user: User): Promise<void> {
  await selectQuestion(user, 'What will it cost?');
  const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
  await user.clear(box);
  await user.type(box, 'What will it cost in total?');
  await user.tab();
  await screen.findByText(/^Saved /);
}
const publishButton = () => screen.getByRole('button', { name: 'Publish…' });
const step = () => screen.findByRole('region', { name: 'Publish Innovation version 2' });

describe('The outline starts shut', () => {
  it('shows only the headings of the sections and areas until one is opened', async () => {
    await openEditor(fake(), '', { groups: 'closed' });
    for (const t of within(nav()).getAllByRole('button', { expanded: false })) expect(t).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav()).queryByRole('button', { name: /^What will it cost/ })).toBeNull();
  });
});

describe('The publish step stays short', () => {
  it('shows a count and the tick, keeps four or more warnings folded, and names a thing once', async () => {
    const user = userEvent.setup();
    fake().extraServerWarnings = [1, 2, 3, 4].map(issue);
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    expect(within(s).getByText(/4 warnings need your tick/)).toBeInTheDocument();
    expect(within(s).getByText(/Warning 1 about/)).not.toBeVisible();
    expect(within(s).getByRole('checkbox', { name: /I have read the warnings/ })).toBeInTheDocument();
    expect(within(s).queryByText(/q\.1/)).toBeNull();
  });

  it('opens the list of three or fewer, and hides the standing sentence while the step is open', async () => {
    const user = userEvent.setup();
    fake().extraServerWarnings = [1, 2].map(issue);
    await openEditor(fake());
    await reword(user);
    expect(screen.getByText('Changes apply only to requests started after you publish.')).toBeInTheDocument();
    await user.click(publishButton());
    const s = await step();
    expect(within(s).getByText('Warning 1 about "thing 1".')).toBeInTheDocument();
    expect(screen.queryByText('Changes apply only to requests started after you publish.')).toBeNull();
  });

  it('unticks the tick when the list of warnings changes, and keeps the note', async () => {
    const user = userEvent.setup();
    fake().extraServerWarnings = [issue(1)];
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    await user.type(within(s).getByRole('textbox', { name: /Notes about this version/ }), 'Kept');
    await user.click(within(s).getByRole('checkbox', { name: /I have read the warnings/ }));
    expect(within(s).getByRole('checkbox', { name: /I have read the warnings/ })).toBeChecked();
    fake().extraServerWarnings = [issue(1), issue(2)];
    await user.click(within(s).getByRole('button', { name: 'Cancel' }));
    await selectQuestion(user, 'What will it cost in total?');
    const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
    await user.type(box, '?');
    await user.tab();
    await screen.findByText(/^Saved /);
    await user.click(publishButton());
    const again = await step();
    await waitFor(() => expect(within(again).getByRole('checkbox', { name: /I have read the warnings/ })).not.toBeChecked());
    expect(within(again).getByRole('textbox', { name: /Notes about this version/ })).toHaveValue('Kept');
  });
});

describe('A lost answer never claims another administrator’s publish', () => {
  it('says plainly that the version is theirs, and that this one was not published, and keeps the note', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    await user.type(within(s).getByRole('textbox', { name: /Notes about this version/ }), 'Mine');
    fake().otherAdminPublishes('Theirs');
    fake().publishLost = 'before';
    await user.click(within(s).getByRole('button', { name: 'Publish Innovation version 2' }));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/Version 2 was published by Bea Lin\. This one was not published\./)).toBeInTheDocument();
    expect(screen.queryByText(/^Published Innovation version/)).toBeNull();
    // the page now knows version 2 exists, so the step offers version 3 and keeps the note
    expect(within(await screen.findByRole('region', { name: 'Publish Innovation version 3' })).getByRole('textbox', { name: /Notes about this version/ })).toHaveValue('Mine');
  });
});

describe('Reading again', () => {
  it('says a failed read and offers it again', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    fake().publishLost = 'before';
    await user.click(within(await step()).getByRole('button', { name: 'Publish Innovation version 2' }));
    const reload = await screen.findByRole('button', { name: 'Reload' });
    fake().failDraftRead = true;
    await user.click(reload);
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/could not be read/)).toBeNull());
  });
});

describe('Focus', () => {
  it('goes to the step’s heading, back to Publish… on Cancel, and to the message after publishing', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    expect(within(s).getByRole('heading', { name: 'Publish Innovation version 2' })).toHaveFocus();
    await user.click(within(s).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(publishButton()).toHaveFocus());
    await user.click(publishButton());
    await user.click(within(await step()).getByRole('button', { name: 'Publish Innovation version 2' }));
    const msg = await screen.findByText(/Published Innovation version 2\./);
    await waitFor(() => expect(msg.closest('[role="status"]')).toHaveFocus());
  });
});

describe('On a phone', () => {
  it('folds the outline to one line naming the item, brings the editor heading into focus, and opens the outline again on one press', async () => {
    const user = userEvent.setup();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      await openEditor(fake(), '', { groups: 'closed' });
      await user.click(within(nav()).getByRole('button', { name: /^Basics \(/ }));
      await user.click(await within(nav()).findByRole('button', { name: /^What will it cost/ }));
      const fold = await within(nav()).findByRole('button', { name: /^Outline: What will it cost/ });
      expect(fold).toHaveAttribute('aria-expanded', 'false');
      expect(within(nav()).queryByRole('button', { name: /^Questions \(/ })).toBeNull();
      await waitFor(() => expect(editorRegion().contains(document.activeElement)).toBe(true));
      await user.click(fold);
      expect(within(nav()).getByRole('button', { name: /^Questions \(/ })).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('The publish step after a refusal or a lost answer', () => {
  it('clears the stale refusal after reading again and says so briefly', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await user.click(within(s).getByRole('button', { name: 'Publish Innovation version 2' }));
    await user.click(await screen.findByRole('button', { name: 'Read the draft again' }));
    await waitFor(() => expect(screen.queryByText(/It was not published: the draft changed/)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Read the draft again' })).toBeNull();
    expect(await screen.findByText('The draft was read again. Look at the changes, then publish.')).toBeInTheDocument();
  });

  it('says plainly that it was not published when the version is not there, and keeps the note', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    await user.type(within(s).getByRole('textbox', { name: /Notes about this version/ }), 'Keep me');
    fake().publishLost = 'before';
    await user.click(within(s).getByRole('button', { name: 'Publish Innovation version 2' }));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('It is not published yet. Your note is kept. If you publish again and it was published meanwhile, nothing is published twice.')).toBeInTheDocument();
    expect(within(await step()).getByRole('textbox', { name: /Notes about this version/ })).toHaveValue('Keep me');
  });
});
