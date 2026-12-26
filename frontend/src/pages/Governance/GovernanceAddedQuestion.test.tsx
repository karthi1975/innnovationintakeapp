/** A2 (QA-full-review-2026-12-23): an administrator adds a required question to the governance step. It is drawn, can be answered, and the decision goes through. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });

describe('a required question added to the governance step', () => {
  beforeEach(() => {
    inGovernance();
    const d = structuredClone(fake().definition);
    d.questions.push({ id: 'gov.risk', sectionId: 'gov', label: 'What is the main risk?', type: 'longText', groups: [], required: true } as never);
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds.push('gov.risk');
    fake().definition = d;
  });

  it('is drawn, holds the decision until it is answered, and is sent with the decision', async () => {
    const user = userEvent.setup();
    await openGovernance();
    const box = await screen.findByRole('textbox', { name: /What is the main risk/ });
    await user.click(screen.getByRole('radio', { name: 'Approved' }));
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Still to answer: What is the main risk?');
    await user.type(box, 'Staffing.');
    expect(record()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect((fake().writes()[0]!.body as { answers: Record<string, unknown> }).answers).toMatchObject({ 'gov.decision': 'approved', 'gov.risk': 'Staffing.' });
  });
});
