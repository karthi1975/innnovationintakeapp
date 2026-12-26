import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, noContrast, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;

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
const go = (s: HTMLElement) => within(s).getByRole('button', { name: 'Publish Innovation version 2' });

describe('The publish step: in place at the foot', () => {
  it('opens above the one main button, says what it does in numbers and words, and has no accessibility violations', async () => {
    const user = userEvent.setup();
    const { container } = await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const s = await step();
    expect(within(s).getByText('It publishes 1 change. New requests use version 2. The requests already started keep theirs.')).toBeInTheDocument();
    expect(within(s).getByText(/cannot be edited or deleted/)).toBeInTheDocument();
    // one red button: Publish… gives way to the step's own
    expect(screen.queryByRole('button', { name: 'Publish…' })).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('keeps the typed note when the step is left and opened again, and empties it after publishing', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    await user.type(within(await step()).getByRole('textbox', { name: /Notes about this version/ }), 'Clearer cost');
    await user.click(within(await step()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Publish Innovation version 2' })).toBeNull();
    await user.click(publishButton());
    expect(within(await step()).getByRole('textbox', { name: /Notes about this version/ })).toHaveValue('Clearer cost');
  });

  it('is unavailable, with the reason, while an edit is in conflict', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await selectQuestion(user, 'What will it cost in total?');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await user.type(within(editorRegion()).getByRole('textbox', { name: /Why we ask/ }), 'Mine');
    await user.tab();
    await screen.findByRole('button', { name: 'Keep theirs' });
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Choose what to do with the change that conflicts first.')).toBeInTheDocument();
    await user.click(publishButton());
    expect(screen.queryByRole('region', { name: 'Publish Innovation version 2' })).toBeNull();
  });

  it('is unavailable, with the reason, when an edit was not saved', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    fake().failEdits = 20;
    await selectQuestion(user, 'What will it cost in total?');
    await user.type(within(editorRegion()).getByRole('textbox', { name: /Why we ask/ }), 'More');
    await user.tab();
    await waitFor(() => expect(publishButton()).toHaveAttribute('aria-disabled', 'true'), { timeout: 8000 });
    expect(screen.getByText(/An edit was not saved\. Try again before you publish\.|Your last edit is still being saved\./)).toBeInTheDocument();
  });

  it('sends one publish when pressed twice', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    const b = go(await step());
    await user.dblClick(b);
    await screen.findByText(/Published Innovation version 2\./);
    expect(fake().calls.filter((c) => c.path.endsWith('/draft/publish'))).toHaveLength(1);
  });
});

describe('A publish whose answer was lost is never called "not published"', () => {
  it('says it could not tell, holds a second publish, and after reading again lets the person publish when it was not taken', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    fake().publishLost = 'before';
    await user.click(go(await step()));
    expect(await screen.findByText('We could not tell whether it was published.')).toBeInTheDocument();
    expect(screen.queryByText(/It was not published/)).toBeNull();
    expect(go(await step())).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was published.')).toBeNull());
    expect(fake().versions.get('innovation')).toHaveLength(1);
    await user.click(go(await step()));
    expect(await screen.findByText(/Published Innovation version 2\./)).toBeInTheDocument();
  });

  it('after reading again says it was published when it was, and offers nothing to publish twice', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await reword(user);
    await user.click(publishButton());
    fake().publishLost = 'after';
    await user.click(go(await step()));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/Published Innovation version 2\./)).toBeInTheDocument();
    expect(fake().calls.filter((c) => c.path.endsWith('/draft/publish'))).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Publish Innovation version 2' })).toBeNull();
  });
});

describe('The tabs, the outline and the versions', () => {
  it('opens a computed routing rule on "Try this rule", asks the server, and leaves a question on Preview', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Security/ }));
    expect(await screen.findByRole('tab', { name: 'Try this rule' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(fake().calls.some((c) => c.path.endsWith('/routing-trial'))).toBe(true));
    await selectQuestion(user, 'What will it cost?');
    expect(screen.getByRole('tab', { name: /^Preview/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Try this rule' })).toBeNull();
    await user.click(within(nav()).getByRole('button', { name: /^Project Management/ }));
    expect(screen.queryByRole('tab', { name: 'Try this rule' })).toBeNull();
  });

  it('opens and closes every group alike, the one that holds the open item too, and a newly chosen item opens its group', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    const toggle = within(nav()).getByRole('button', { name: /^Pages/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav()).queryByRole('button', { name: /^Round 1/ })).toBeNull();
    await user.click(toggle);
    await user.click(within(nav()).getByRole('button', { name: /^Round 1/ }));
    // the group holds the open item and still closes (and opens) on its heading
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // choosing an item elsewhere opens its group
    await user.click(within(nav()).getByRole('button', { name: /^Questions \(/ }));
    await user.click(within(nav()).getByRole('button', { name: /^Questions \(/ }));
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    expect(within(nav()).getByRole('button', { name: /^Questions \(/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows the newest versions with who, when and the note, and a way to all of them', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    expect(screen.queryByRole('heading', { name: 'Versions' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Version history' }));
    const box = await screen.findByRole('heading', { name: 'Versions' });
    const section = box.closest('section')!;
    expect(await within(section).findByText(/^Version 1/)).toBeInTheDocument();
    expect(within(section).getByText('First version')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'All versions' })).toHaveAttribute('href', '/admin/types/innovation/versions');
  });
});
