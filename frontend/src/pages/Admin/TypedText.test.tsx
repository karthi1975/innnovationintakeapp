/** Text still being typed never disappears because the saved value changed under it. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { editorRegion, installFakeAdmin, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const labelOf = (id: string): string | undefined => fake().draftOf().definition.questions.find((q) => q.id === id)?.label;
const questionBox = () => within(editorRegion()).getByRole('textbox', { name: /^Question/ });

/** Saves of the question q.size take a while, so the page is busy when the person moves on. */
function slowSizeSaves(): void {
  const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
  api.defaults.adapter = ((c: { url?: string; data?: string }) =>
    /draft\/edits$/.test(c.url ?? '') && String(c.data ?? '').includes('"q.size"') ? new Promise((r) => setTimeout(r, 400)).then(() => real(c as never)) : real(c as never)) as never;
}

/** Ada rewords question X (slow save), moves on to question Z, and Bo has just changed Z. */
async function startedTyping(user: User, typed: string | null): Promise<void> {
  slowSizeSaves();
  await openEditor(fake());
  await selectQuestion(user, 'How many people will use it?');
  const box = questionBox();
  await user.clear(box);
  await user.type(box, 'How many staff will use it?');
  await selectQuestion(user, 'What will it cost?'); // leaving the box sends X, slowly
  fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'Bo cost' } });
  if (typed !== null) {
    await user.clear(questionBox());
    await user.type(questionBox(), typed);
  }
}

describe('typed words are kept when the saved value changes under them', () => {
  it('keeps the words and the cursor, says so, and leaving the box gives the normal conflict', async () => {
    const user = userEvent.setup();
    await startedTyping(user, 'Ada is writing this');
    await screen.findByText(/^Saved /);
    expect(questionBox()).toHaveValue('Ada is writing this');
    expect(questionBox()).toHaveFocus();
    expect(await screen.findByText(/Someone else changed this while you were typing/)).toBeInTheDocument();
    await user.tab();
    expect(await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/)).toBeInTheDocument();
    expect(labelOf('q.cost')).toBe('Bo cost');
    await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
    await screen.findByText(/^Saved /);
    expect(labelOf('q.cost')).toBe('Ada is writing this');
  });

  it('the notice is true: it does not say their change is included while words are kept', async () => {
    const user = userEvent.setup();
    await startedTyping(user, 'Ada is writing this');
    await screen.findByText(/^Saved /);
    const notice = await screen.findByText(/also changed another item/);
    expect(notice.textContent).toMatch(/your words are kept/);
    expect(notice.textContent).not.toMatch(/included now/);
  });

  it('a box nobody is typing in takes the new value at once, and the notice says it is included', async () => {
    const user = userEvent.setup();
    await startedTyping(user, null);
    await screen.findByText(/^Saved /);
    await screen.findByDisplayValue('Bo cost');
    expect((await screen.findByText(/also changed another item/)).textContent).toMatch(/included now/);
  });

  it('typed words equal to the new value are simply saved: no warning, nothing sent for them', async () => {
    const user = userEvent.setup();
    await startedTyping(user, 'Bo cost');
    await screen.findByText(/^Saved /);
    expect(screen.queryByText(/Someone else changed this while you were typing/)).toBeNull();
    const sent = fake().edits().length;
    await user.tab();
    expect(fake().edits().length).toBe(sent);
    expect(screen.queryByText(/^The question “[^”]*” was changed by someone else\.$/)).toBeNull();
  });
});
