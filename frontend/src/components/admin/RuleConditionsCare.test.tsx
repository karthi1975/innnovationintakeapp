import { FluentProvider } from '@fluentui/react-components';
import type { Condition } from '@intake/shared/definitions/types';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { innovationDefinition } from '../../test/fakeAdminApi.ts';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { RuleConditions } from './RuleConditions.tsx';

const def = innovationDefinition();
const questions = new Map(def.questions.map((q) => [q.id, q] as const));
const KIND = { answer: 'q.kind' };
const first: Condition = { in: [KIND, ['opt.a', 'opt.b']] };
const second: Condition = { all: [{ in: [KIND, ['opt.a']] }, { gt: [{ answer: 'q.size' }, 10] }] };
const builder = {
  allowed: def.questions,
  everyQuestion: def.questions,
  scopeNote: 'x',
  resultWords: { yes: 'y', no: 'n' },
  answers: {},
  onAnswerChange: () => undefined,
};
function mount(when: Condition, onChange: (c: Condition) => void = () => undefined) {
  const view = (w: Condition) => (
    <FluentProvider theme={utahHealthTheme}>
      <RuleConditions when={w} questions={questions} builder={builder} onChange={onChange} />
    </FluentProvider>
  );
  const r = render(view(when));
  return { ...r, set: (w: Condition) => r.rerender(view(w)) };
}
const head = (re: RegExp) => screen.getByRole('button', { name: re });

describe('A condition being typed is never lost without a word', () => {
  it('stays when its condition is closed, says it is not finished, and comes back as it was', async () => {
    const user = userEvent.setup();
    mount({ any: [first, second] });
    await user.click(head(/is more than 10/));
    await user.click(screen.getByRole('button', { name: 'Add a condition' }));
    expect(screen.getAllByRole('combobox', { name: 'Question' })).toHaveLength(3);
    await user.click(head(/is more than 10/));
    expect(head(/not finished/)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('combobox', { name: 'Question' })).toHaveLength(0);
    await user.click(head(/not finished/));
    expect(screen.getAllByRole('combobox', { name: 'Question' })).toHaveLength(3);
  });

  it('is not dropped by Cancel: the button says Discard, so nothing goes by a quiet press', async () => {
    const user = userEvent.setup();
    mount({ any: [first, second] });
    await user.click(screen.getByRole('button', { name: 'Add another condition' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a condition' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Discard this condition' }));
    expect(screen.getByRole('button', { name: 'Add another condition' })).toHaveFocus();
  });

  it('says so when the rule changes under a condition that was not finished, and then writes only from the new rule', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { set } = mount({ any: [first, second] }, onChange);
    await user.click(head(/is more than 10/));
    await user.click(screen.getByRole('button', { name: 'Add a condition' }));
    const changed: Condition = { any: [{ in: [KIND, ['opt.b']] }, { all: [{ in: [KIND, ['opt.a']] }, { gt: [{ answer: 'q.size' }, 99] }] }] };
    await act(async () => set(changed));
    expect(await screen.findByText('The rule changed while you were typing, so the condition that was not finished was cleared.')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: 'Question' })).toHaveLength(2);
    expect(onChange).not.toHaveBeenCalled();
    const value = screen.getByRole('spinbutton', { name: 'Value' });
    await user.clear(value);
    await user.type(value, '5');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const sent = JSON.stringify(onChange.mock.calls.at(-1)![0]);
    expect(sent).toContain('"in":[{"answer":"q.kind"},["opt.b"]]');
    expect(sent).toContain('"gt":[{"answer":"q.size"},5]');
    expect(sent).not.toContain('99');
  });
});

describe('Focus goes to a button, never to the page', () => {
  it('after Remove it lands on a condition, and after a finished new one the new condition is open and holds focus', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { set } = mount({ any: [first, second] }, onChange);
    await user.click(head(/is more than 10/));
    await user.click(screen.getByRole('button', { name: 'Remove this condition from the rule' }));
    expect(head(/is one of/)).toHaveFocus();
    expect(onChange).toHaveBeenCalledWith(first);
    set(first);
    await user.click(screen.getByRole('button', { name: 'Add another condition' }));
    await user.click(screen.getByRole('button', { name: 'Add a condition' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Question' }), 'q.flag');
    await user.selectOptions(screen.getByRole('combobox', { name: 'How to compare' }), 'yes');
    const next: Condition = { any: [first, { isTrue: { answer: 'q.flag' } }] };
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    set(next);
    const added = await screen.findByRole('button', { name: /is Yes/ });
    expect(added).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(added).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Add a condition' })).toBeInTheDocument();
  });

  it('the refusal to take off the last answer is announced and tied to its group', async () => {
    const user = userEvent.setup();
    mount({ any: [{ in: [KIND, ['opt.a']] }, second] });
    await user.click(head(/is “Software”$/));
    await user.click(screen.getByRole('checkbox', { name: 'Software' }));
    const say = screen.getByRole('alert');
    expect(say).toHaveTextContent('Choose at least one answer.');
    expect(screen.getByRole('group', { name: /^Answers for/ })).toHaveAccessibleDescription('Choose at least one answer.');
  });
});

describe('The arrows beside long sentences', () => {
  it('never shrink', () => {
    mount({ any: [first, second] });
    const arrow = head(/is more than 10/).querySelector('svg');
    expect(arrow).not.toBeNull();
    expect(getComputedStyle(arrow as Element).flexShrink).toBe('0');
  });
});
