/** A request pinned to a definition stored before D-90 can still record "Approved with conditions", with its conditions. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
const bodyOf = (n: number) => fake().writes()[n]!.body as { answers: Record<string, unknown> };

describe('a request pinned to a definition from before D-90', () => {
  beforeEach(() => {
    inGovernance();
    const d = structuredClone(fake().definition);
    const decision = d.questions.find((q) => q.id === 'gov.decision')!;
    decision.options = [
      { id: 'approved', label: 'Approved' },
      { id: 'approvedWithConditions', label: 'Approved with conditions' },
      { id: 'declined', label: 'Declined' },
    ];
    delete decision.caption;
    const when = {
      label: 'Approved with conditions',
      eq: [{ answer: 'gov.decision' }, 'approvedWithConditions'],
    } as never;
    d.questions.splice(d.questions.findIndex((q) => q.id === 'gov.decision') + 1, 0, {
      id: 'gov.conditions',
      sectionId: 'gov',
      label: 'What are the conditions?',
      type: 'longText',
      groups: [],
      required: when,
      visibleWhen: when,
    });
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds = ['gov.body', 'gov.decision', 'gov.conditions', 'gov.date'];
    fake().definition = d;
  });

  it('draws "Approved with conditions", asks for its conditions only then, and records it with them', async () => {
    const user = userEvent.setup();
    await openGovernance();
    expect(screen.queryByRole('textbox', { name: /What are the conditions/ })).toBeNull();
    await user.click(await screen.findByRole('radio', { name: 'Approved with conditions' }));
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Still to answer: What are the conditions?');
    await user.type(screen.getByRole('textbox', { name: /What are the conditions/ }), 'Review in a year.');
    expect(screen.getByText(/^Records “Approved with conditions” by EAC, .*, with 1 more answer\./)).toBeInTheDocument();
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect(bodyOf(0).answers).toMatchObject({
      'gov.decision': 'approvedWithConditions',
      'gov.conditions': 'Review in a year.',
    });
    expect(fake().writes()[1]).toMatchObject({
      body: { transitionId: 'recordDecision' },
    });
    expect(await screen.findByText('Review in a year.')).toBeInTheDocument();
  });

  it('does not send the conditions typed for an outcome that was then changed', async () => {
    const user = userEvent.setup();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved with conditions' }));
    await user.type(screen.getByRole('textbox', { name: /What are the conditions/ }), 'Only with audit.');
    await user.click(screen.getByRole('radio', { name: 'Declined' }));
    expect(screen.queryByRole('textbox', { name: /What are the conditions/ })).toBeNull();
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect(Object.keys(bodyOf(0).answers).sort()).toEqual(['gov.body', 'gov.date', 'gov.decision']);
  });
});
