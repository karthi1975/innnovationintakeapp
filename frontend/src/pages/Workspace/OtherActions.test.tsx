import type { TransitionAction } from '@intake/shared/api/submissions';
import type { Transition } from '@intake/shared/definitions/types';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppDetailsCorner } from '../../components/request/index.ts';
import { stepSentence } from './AppStepFoot.tsx';
import { OtherActions, type OtherActionsProps } from './OtherActions.tsx';

const act = (transitionId: string, over: Partial<TransitionAction> = {}): TransitionAction => ({ transitionId, label: transitionId, allowed: true, reasons: [], reason: 'none', ...over });
const BACK = act('backToTriage', { label: 'Back to the intake coordinator', reason: 'required' });
const REOPEN = act('reopen', { label: 'Reopen', reason: 'required' });
const SPECS = [
  { id: 'backToTriage', reasonVisibleToSubmitter: true, undoable: false },
  { id: 'reopen', reasonVisibleToSubmitter: true, undoable: false },
] as unknown as Transition[];

function Corner(over: Partial<OtherActionsProps> = {}) {
  const [open, setOpen] = useState('none');
  return (
    <AppDetailsCorner>
      <OtherActions
        steps={[BACK]}
        transitions={SPECS}
        submitterName="Sam Ortiz"
        stageId="domainReview"
        governanceHref="/submissions/s1/governance"
        open={open}
        onOpen={setOpen}
        onRun={vi.fn(async () => undefined)}
        {...over}
      />
    </AppDetailsCorner>
  );
}
const openCorner = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: /^Details/ }));
  await screen.findByRole('dialog');
};

describe('OtherActions: the corner box', () => {
  it("lists the steps that are not the foot's, and a step with a reason opens in place with the sentence of the workflow", async () => {
    const onRun = vi.fn(async () => undefined);
    renderWithProviders(<Corner onRun={onRun} />);
    await openCorner();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the intake coordinator…' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Your reason' }), 'Wrong domain list.');
    expect(screen.getByText(stepSentence(BACK, SPECS[0], 'Sam Ortiz'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the intake coordinator' }));
    expect(onRun).toHaveBeenCalledWith(BACK, 'Wrong domain list.');
  });

  it('Reopen asks why it is being reopened', async () => {
    renderWithProviders(<Corner steps={[REOPEN]} stageId="decided" />);
    await openCorner();
    await userEvent.click(screen.getByRole('button', { name: 'Reopen…' }));
    expect(await screen.findByRole('textbox', { name: 'Why is it being reopened?' })).toBeInTheDocument();
  });

  it('a step with no reason is taken at once', async () => {
    const onRun = vi.fn(async () => undefined);
    const plain = act('somethingNew', { label: 'Do it' });
    renderWithProviders(<Corner steps={[plain]} onRun={onRun} />);
    await openCorner();
    await userEvent.click(screen.getByRole('button', { name: 'Do it' }));
    expect(onRun).toHaveBeenCalledWith(plain, undefined);
  });

  it('links to the governance page once the IT domains have it, and not before', async () => {
    const { unmount } = renderWithProviders(<Corner stageId="domainReview" />);
    await openCorner();
    expect(screen.getByRole('link', { name: 'Sign-offs and governance' })).toHaveAttribute('href', '/submissions/s1/governance');
    unmount();
    renderWithProviders(<Corner stageId="triage" />);
    await openCorner();
    expect(screen.queryByRole('link', { name: 'Sign-offs and governance' })).toBeNull();
  });

  it('Move to another version is there for an administrator only', async () => {
    const onMove = vi.fn();
    const { unmount } = renderWithProviders(<Corner onMove={onMove} />);
    await openCorner();
    await userEvent.click(screen.getByRole('button', { name: 'Move to another version…' }));
    expect(onMove).toHaveBeenCalled();
    unmount();
    renderWithProviders(<Corner />);
    await openCorner();
    expect(screen.queryByRole('button', { name: /Move to another version/ })).toBeNull();
  });

  it('holds what the page gives it, such as the PDF button', async () => {
    renderWithProviders(<Corner>{<button type="button">Export to PDF</button>}</Corner>);
    await openCorner();
    expect(screen.getByRole('button', { name: 'Export to PDF' })).toBeInTheDocument();
  });

  it('has no axe violations with a step open', async () => {
    renderWithProviders(<Corner />);
    await openCorner();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the intake coordinator…' }));
    await screen.findByRole('textbox');
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
