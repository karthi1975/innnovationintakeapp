/** H2: a second change to the same question, made while its conflict waits, joins the first. Nothing is dropped. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
const q = (id: string) => fake().draftOf().definition.questions.find((x) => x.id === id);
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });

async function conflictThenSecondChange(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await openEditor(fake());
  await selectQuestion(user, 'What will it cost?');
  fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'Bo cost' } });
  await user.clear(box(/^Question/));
  await user.type(box(/^Question/), 'Ada cost words');
  await user.tab();
  await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/);
  await user.type(box(/^Short name/), 'Cost');
  await user.tab();
}

describe('a second change while the conflict waits', () => {
  it('the bar names both, and Reapply mine sends both', async () => {
    const user = userEvent.setup();
    await conflictThenSecondChange(user);
    const bar = (await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/)).closest('[role="alert"]') as HTMLElement;
    expect(bar.textContent).toMatch(/Your 2 changes were not saved: Question \(“Ada cost words”\), Short name \(“Cost”\)\./);
    expect(q('q.cost')?.label).toBe('Bo cost');
    await user.click(within(bar).getByRole('button', { name: 'Reapply mine' }));
    await screen.findByText(/^Saved /);
    expect([q('q.cost')?.label, q('q.cost')?.shortLabel]).toEqual(['Ada cost words', 'Cost']);
  });

  it('Keep theirs gives both up: nothing of mine is sent', async () => {
    const user = userEvent.setup();
    await conflictThenSecondChange(user);
    await user.click(await screen.findByRole('button', { name: 'Keep theirs' }));
    expect(screen.queryByText(/^The question “[^”]*” was changed by someone else\.$/)).toBeNull();
    expect([q('q.cost')?.label, q('q.cost')?.shortLabel]).toEqual(['Bo cost', undefined]);
  });
});

describe('a change of another kind to the same question while its conflict waits', () => {
  const requiredOf = () => q('q.cost')?.required;
  async function textConflict(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'Bo cost' } });
    await user.clear(box(/^Question/));
    await user.type(box(/^Question/), 'Ada cost words');
    await user.tab();
    await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/);
  }
  const barOf = async () => ((await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/)).closest('[role="alert"]') as HTMLElement);

  it('Required switched: the radio shows it, the bar names both, Reapply mine saves both', async () => {
    const user = userEvent.setup();
    await textConflict(user);
    const was = requiredOf();
    const target = was === true ? 'Never' : 'Always';
    await user.click(within(editorRegion()).getByRole('radio', { name: target }));
    expect(within(editorRegion()).getByRole('radio', { name: target })).toBeChecked();
    const bar = await barOf();
    expect(bar.textContent).toMatch(/Your 2 changes were not saved: Question \(“Ada cost words”\), Must it be answered\?/);
    expect(requiredOf() === true).toBe(was === true);
    await user.click(within(bar).getByRole('button', { name: 'Reapply mine' }));
    await screen.findByText(/^Saved /);
    expect(q('q.cost')?.label).toBe('Ada cost words');
    expect(requiredOf() === true).toBe(target === 'Always');
  });

  it('the question removed: the bar says so, and Reapply mine removes it', async () => {
    const user = userEvent.setup();
    await textConflict(user);
    await user.click(within(editorRegion()).getByRole('button', { name: /Remove this question/ }));
    await user.click(await screen.findByRole('button', { name: /^Remove “/ }));
    const bar = await barOf();
    expect(bar.textContent).toMatch(/Removing it/);
    expect(q('q.cost')).toBeDefined();
    await user.click(within(bar).getByRole('button', { name: 'Reapply mine' }));
    await screen.findByText(/^Saved /);
    expect(q('q.cost')).toBeUndefined();
  });

  it('Required in conflict first, then words typed: both wait, and both are saved', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    const was = requiredOf();
    const target = was === true ? 'Never' : 'Always';
    fake().otherAdminEdit({ op: 'setRequired', questionId: 'q.cost', required: target !== 'Always' });
    await user.click(within(editorRegion()).getByRole('radio', { name: target }));
    await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/);
    await user.clear(box(/^Question/));
    await user.type(box(/^Question/), 'Ada cost words');
    await user.tab();
    expect(box(/^Question/)).toHaveValue('Ada cost words');
    const bar = await barOf();
    expect(bar.textContent).toMatch(/Your 2 changes were not saved: Must it be answered\?, Question \(“Ada cost words”\)\./);
    await user.click(within(bar).getByRole('button', { name: 'Reapply mine' }));
    await screen.findByText(/^Saved /);
    expect(q('q.cost')?.label).toBe('Ada cost words');
    expect(requiredOf() === true).toBe(target === 'Always');
  });
});


it('changed again after "See theirs": Reapply mine says so, offers theirs again, and saves once it was told', async () => {
  const user = userEvent.setup();
  await openEditor(fake());
  await selectQuestion(user, 'What will it cost?');
  const theirs = (label: string) => fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label } });
  theirs('Bo cost');
  await user.clear(box(/^Question/));
  await user.type(box(/^Question/), 'Ada cost words');
  await user.tab();
  await user.click(await screen.findByRole('button', { name: 'See theirs' }));
  await screen.findByText(/You are looking at their version/);
  theirs('Bo cost again');
  await user.type(box(/^Short name/), 'A short name that is far too long');
  await user.tab();
  await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
  const bar = (await screen.findByText(/^The question “[^”]*” was changed again by someone else\.$/)).closest('[role="alert"]') as HTMLElement;
  expect(bar).toHaveTextContent('Your change is still waiting: Question (“Ada cost words”).');
  expect(q('q.cost')?.label).toBe('Bo cost again');
  expect(box(/^Short name/)).toHaveValue('A short name that is far too long');
  await user.click(await within(bar).findByRole('button', { name: 'See theirs' }));
  await screen.findByText(/You are looking at their version/);
  expect(box(/^Question/)).toHaveValue('Bo cost again');
  await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
  await screen.findByText(/^Saved /);
  expect(q('q.cost')?.label).toBe('Ada cost words');
});
