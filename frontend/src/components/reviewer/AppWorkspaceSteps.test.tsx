import type { TransitionAction } from '@intake/shared/api/submissions';
import type { Transition } from '@intake/shared/definitions/types';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppWorkspaceSteps } from './AppWorkspaceSteps.tsx';

const wrong = (transitionId: string, label: string): TransitionAction => ({ transitionId, label, allowed: false, code: 'WRONG_STAGE', reasons: ['This step is not available in the current stage.'], reason: 'none' });
const reopen: TransitionAction = { transitionId: 'reopen', label: 'Reopen', allowed: true, reasons: [], reason: 'required' };
const spec = { id: 'reopen', label: 'Reopen', reason: 'required', reasonVisibleToSubmitter: true, undoable: false } as unknown as Transition;

const show = (actions: TransitionAction[], onRun = vi.fn().mockResolvedValue(undefined)) =>
  render(<AppWorkspaceSteps requestName="INN-1" actions={actions} transitions={[spec]} onRun={onRun} describeError={String} onDirectError={vi.fn()} />);

describe('every step the server allows is offered', () => {
  it('offers Reopen on a decided request, asks for a reason and tells the submitter will see it', async () => {
    const user = userEvent.setup();
    const onRun = vi.fn().mockResolvedValue(undefined);
    show([wrong('startAssessment', 'Start assessment'), reopen], onRun);
    expect(screen.queryByText('There is no step to take from here.')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Reopen/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('The submitter will see this.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox'), 'New facts came in.');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen INN-1' }));
    await waitFor(() => expect(onRun).toHaveBeenCalledWith(reopen, 'New facts came in.'));
  });

  it('shows a future allowed step it has never heard of, but not steps that need another screen', () => {
    show([{ transitionId: 'brandNew', label: 'Brand new step', allowed: true, reasons: [], reason: 'none' }, { transitionId: 'toGovernance', label: 'Send to governance', allowed: true, reasons: [], reason: 'none' }]);
    expect(screen.getByRole('button', { name: 'Brand new step' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /governance/ })).toBeNull();
  });
});

describe('steps that belong to the governance screen are links to it (UX-5)', () => {
  const act = (id: string, label: string, allowed = true): TransitionAction => ({ transitionId: id, label, allowed, reasons: [], reason: 'none' });
  const showLinks = (actions: TransitionAction[]) =>
    render(
      <MemoryRouter>
        <AppWorkspaceSteps requestName="ITR-1" governanceHref="/submissions/s1/governance" actions={actions} onRun={vi.fn()} describeError={String} onDirectError={vi.fn()} />
      </MemoryRouter>,
    );

  it('offers "Send to governance…" as a link to the send place when that step is allowed', () => {
    showLinks([act('toGovernance', 'Send to governance'), wrong('recordDecision', 'Record decision')]);
    expect(screen.getByRole('link', { name: 'Send to governance…' })).toHaveAttribute('href', '/submissions/s1/governance#send');
    expect(screen.queryByRole('link', { name: /Record the decision/ })).toBeNull();
    expect(screen.queryByText('There is no step to take from here.')).toBeNull();
  });

  it('offers "Record the decision…" as a link to the record place', () => {
    showLinks([act('recordDecision', 'Record decision')]);
    expect(screen.getByRole('link', { name: 'Record the decision…' })).toHaveAttribute('href', '/submissions/s1/governance#record');
  });

  it('offers "Record the decision…" while the decision answers are not saved yet: unmet answers are not a block on the person', () => {
    const unmet: TransitionAction = { transitionId: 'recordDecision', label: 'Record decision', allowed: false, code: 'REQUIREMENT_UNMET', reasons: ['Answer "What is the decision?" to continue.'], reason: 'none' };
    showLinks([unmet]);
    expect(screen.getByRole('link', { name: 'Record the decision…' })).toHaveAttribute('href', '/submissions/s1/governance#record');
    expect(screen.queryByText('There is no step to take from here.')).toBeNull();
  });

  it('does not offer it to someone whose role may not record it, or in another stage', () => {
    showLinks([{ transitionId: 'recordDecision', label: 'Record decision', allowed: false, code: 'WRONG_ROLE', reasons: ['Not your role.'], reason: 'none' }]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('There is no step to take from here.')).toBeInTheDocument();
  });

  it('shows no link for a step this person may not take, and still says there is nothing to do when nothing is allowed', () => {
    showLinks([act('toGovernance', 'Send to governance', false)]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('There is no step to take from here.')).toBeInTheDocument();
  });
});
