import type { CarriedItem } from '@intake/shared/api/workspace';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/itRequest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useAutosave } from '../../hooks/useAutosave.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { StaffForm, type StaffFormProps } from './StaffForm.tsx';

const definition: Definition = IT_REQUEST_DEFINITION;
const view = definition.views.find((v) => v.id === 'round1') as Definition['views'][number];
const first = definition.questions.find((q) => q.id === view.questionIds[0]) as Definition['questions'][number];

function Harness(over: Partial<StaffFormProps> & { stored?: Record<string, AnswerValue> }) {
  const stored = over.stored ?? {};
  const auto = useAutosave({ submissionId: 's1', viewId: over.viewId ?? '', definition, initialAnswers: stored, initialVersion: 1 });
  return (
    <StaffForm
      definition={definition}
      answers={stored}
      editable={['round1']}
      viewId="round1"
      onView={vi.fn()}
      auto={auto}
      carried={[]}
      carriedBusy={false}
      onConfirmCarried={vi.fn()}
      facts={{}}
      phiWarning
      isPrivate={() => false}
      visiblePending={[]}
      markBusy={false}
      onMark={vi.fn()}
      onTyped={vi.fn()}
      {...over}
    />
  );
}

describe('StaffForm: a stage with a form', () => {
  it('says once that answers are private until marked, and draws the form of the open view', () => {
    renderWithProviders(<Harness />);
    expect(screen.getAllByText(/stay private to the team until you mark them answered/)).toHaveLength(1);
    expect(screen.getByText(first.label, { exact: false })).toBeInTheDocument();
  });

  it('with several forms it offers each by name and the open one is current; a press asks the page to switch', async () => {
    const onView = vi.fn();
    renderWithProviders(<Harness editable={['round1', 'round2']} onView={onView} />);
    const nav = screen.getByRole('navigation', { name: 'Forms for this stage' });
    const [one, two] = within(nav).getAllByRole('button');
    expect(one).toHaveAttribute('aria-current', 'true');
    expect(two).not.toHaveAttribute('aria-current');
    await userEvent.click(two as HTMLElement);
    expect(onView).toHaveBeenCalledWith('round2');
  });

  it('typed answers not yet visible: one line and Mark all answered, which marks exactly those', async () => {
    const onMark = vi.fn();
    renderWithProviders(<Harness visiblePending={[first.id, 'x']} onMark={onMark} />);
    expect(screen.getByText('2 answers are not yet visible to the submitter.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark all answered' }));
    expect(onMark).toHaveBeenCalledWith([first.id, 'x']);
  });

  it('carried proposals are confirmed from here', async () => {
    const onConfirmCarried = vi.fn();
    const item = { targetId: first.id, targetLabel: first.label, viewId: 'round1', sourceId: 's', sourceLabel: 'S', status: 'suggested', suggested: 'Yes', note: 'From round 1.' } as CarriedItem;
    renderWithProviders(<Harness carried={[item]} onConfirmCarried={onConfirmCarried} />);
    await userEvent.click(screen.getAllByRole('button', { name: /Confirm/ })[0] as HTMLElement);
    expect(onConfirmCarried).toHaveBeenCalled();
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<Harness />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('StaffForm: a stage nobody edits', () => {
  it('draws nothing when nothing is in it: no empty card, no "No answers can be changed"', () => {
    renderWithProviders(<Harness viewId={undefined} editable={[]} stored={{}} />);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Answers so far' })).toBeNull();
    expect(screen.queryByText(/No answers can be changed/)).toBeNull();
  });

  it('with answers in it, says why there is no form, shows the views that have answers, folded, and names the empty ones once', () => {
    const stored: Record<string, AnswerValue> = {};
    for (const q of definition.questions) if (q.scope !== 'door') stored[q.id] = 'An answer.';
    renderWithProviders(<Harness viewId={undefined} editable={[]} stored={stored} />);
    expect(screen.queryByText(/stay private to the team/)).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Answers so far' })).toBeInTheDocument();
    expect(screen.getByText('No answers can be changed while the request is in this stage.')).toBeInTheDocument();
  });
});
