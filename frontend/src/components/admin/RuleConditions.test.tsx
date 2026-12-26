import type { Condition } from '@intake/shared/definitions/types';
import { waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
const KIND = { answer: 'q.kind' };
const first: Condition = { label: 'Kinds of work', in: [KIND, ['opt.a', 'opt.b']] };
const second: Condition = { all: [{ in: [KIND, ['opt.a']] }, { answered: { answer: 'q.size' } }] };
const third: Condition = { all: [{ in: [KIND, ['opt.b']] }, { gt: [{ answer: 'q.size' }, 10] }] };

async function open(when: Condition) {
  const user = userEvent.setup();
  fake().openDraft();
  const rule = fake().drafts.get('innovation')!.definition.routing.rules[0]!;
  (rule as { when: Condition }).when = when;
  await openEditor(fake());
  await user.click(within(nav()).getByRole('button', { name: /^Security/ }));
  return { user, region: editorRegion() };
}
const press = (region: HTMLElement, text: RegExp) => within(region).getByRole('button', { name: text });

describe('A routing rule reads as sentences, and pressing one opens only that one', () => {
  it('shows each condition as one sentence on a button, all closed', async () => {
    const { region } = await open({ any: [first, second, third] });
    const buttons = within(region).getAllByRole('button', { expanded: false });
    const sentences = buttons.map((b) => b.textContent);
    expect(sentences).toContain('“What kind of work is it?” is one of “Software”, “Process”');
    expect(sentences).toContain('“What kind of work is it?” is “Software”, and “How many people will use it?” has been answered');
    expect(within(region).queryAllByRole('combobox', { name: 'Question' })).toHaveLength(0);
    expect(within(region).queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('opens only the one pressed, as ticks for a sentence, and closes it again with nothing sent', async () => {
    const { user, region } = await open({ any: [first, second, third] });
    const one = press(region, /is one of “Software”, “Process”/);
    await user.click(one);
    expect(one).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(region)
        .getAllByRole('checkbox')
        .map((c) => [c.getAttribute('aria-label') ?? c.parentElement?.textContent, (c as HTMLInputElement).checked]),
    ).toEqual([
      ['Software', true],
      ['Process', true],
    ]);
    expect(press(region, /has been answered/)).toHaveAttribute('aria-expanded', 'false');
    await user.click(one);
    expect(one).toHaveAttribute('aria-expanded', 'false');
    expect(fake().edits()).toHaveLength(0);
  });

  it('changes only that condition when an answer is ticked off, and keeps the others as they were', async () => {
    const { user, region } = await open({ any: [first, second, third] });
    await user.click(press(region, /is one of “Software”, “Process”/));
    await user.click(within(region).getByRole('checkbox', { name: 'Process' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({
      op: 'update',
      collection: 'routingRule',
      id: 'd1',
      set: { when: { any: [{ label: 'Kinds of work', in: [KIND, ['opt.a']] }, second, third] } },
    });
  });

  it('will not take off the last answer: a condition with no answer would never be met', async () => {
    const { user, region } = await open({ any: [{ in: [KIND, ['opt.a']] }, second] });
    await user.click(press(region, /is “Software”$/));
    await user.click(within(region).getByRole('checkbox', { name: 'Software' }));
    expect(within(region).getByText('Choose at least one answer.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('opens a condition that is too much for a sentence in the full builder, for that condition only', async () => {
    const { user, region } = await open({ any: [first, third] });
    await user.click(press(region, /is more than 10/));
    expect(within(region).getAllByRole('combobox', { name: 'Question' })).toHaveLength(2);
    expect(within(region).queryAllByRole('group', { name: /^Answers for/ })).toHaveLength(0);
    expect(within(region).queryByText(/more than one sentence can say/)).toBeNull();
    expect(fake().edits()).toHaveLength(0);
  });

  it('adds a condition as a new sentence only once it is finished, and removes one', async () => {
    const { user, region } = await open({ any: [first, second] });
    await user.click(within(region).getByRole('button', { name: 'Add another condition' }));
    await user.click(within(region).getByRole('button', { name: 'Add a condition' }));
    const q = within(region).getByRole('combobox', { name: 'Question' });
    await user.selectOptions(q, 'q.fact');
    expect(fake().edits()).toHaveLength(0);
    await user.selectOptions(within(region).getByRole('combobox', { name: 'How to compare' }), 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect((fake().edits()[0]!.edit as { set: { when: { any: unknown[] } } }).set.when.any).toHaveLength(3);
    // the new condition opens at once, so "and..." can be added to it: remove that one
    await user.click(within(region).getByRole('button', { name: 'Remove this condition from the rule' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect((fake().edits()[1]!.edit as { set: { when: { any: unknown[] } } }).set.when.any).toHaveLength(2);
  });

  it('is open at once when it is the only condition, and has no accessibility violations', async () => {
    const { region } = await open({ isTrue: { answer: 'q.fact' } });
    expect(within(region).getAllByRole('combobox', { name: 'Question' })).toHaveLength(1);
    expect(await axe(region)).toHaveNoViolations();
  });
});
