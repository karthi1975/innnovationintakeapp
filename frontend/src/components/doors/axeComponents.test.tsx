// Direct accessibility checks for the IT domain components that had only screen-level coverage: the document view, the
// work panel the staff and the owner use, and the read-only "from your request" block.
import { buildDocumentModel } from '@intake/shared/engine/doors/index';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ContextAnswers } from '../renderer/ContextAnswers.tsx';
import { AppDocumentView } from './AppDocumentView.tsx';
import { DoorWork, type DoorWorkProps } from './DoorWork.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const allowed = { allowed: true, reasons: [] };

describe('AppDocumentView', () => {
  it('has no accessibility violations, with filled and empty sections', async () => {
    const model = buildDocumentModel(
      workspaceDefinition(),
      { 'strat.problem': 'Staff wait too long.' },
      { title: 'A request' },
      {
        titlePattern: 'Review of {title}',
        sections: [
          { id: 's1', heading: 'Summary', sources: [{ system: 'title' }] },
          { id: 's2', heading: 'Open points', guidance: 'Say what is open.', sources: [{ answer: 'basics.involvesPHI' }] },
        ],
      },
    );
    const { container } = renderWithProviders(<AppDocumentView model={model} label="Review of A request" />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('ContextAnswers', () => {
  it('has no accessibility violations', async () => {
    const { container } = renderWithProviders(
      <ContextAnswers rows={[{ questionId: 'strat.problem', label: 'What problem does it solve?', display: 'Staff wait too long.', source: 'Answered earlier, in "About the idea"' }]} />,
    );
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('DoorWork', () => {
  let doors: FakeDoorsApi | undefined;
  afterEach(() => doors?.uninstall());

  it('has no accessibility violations for a questions requirement, a waived one and an outside form', async () => {
    const def = withDoorView(workspaceDefinition(), 'sectioned');
    const requirements = [
      requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake questions', viewId: 'doorv', actions: { saveAnswers: allowed, waive: allowed, unwaive: { allowed: false, reasons: ['Not waived.'] } } }),
      requirementView({ requirementId: 'data.old', kind: 'questions', label: 'Old questions', viewId: 'doorv', state: 'waived', reason: 'Waived: not needed', satisfied: true, actions: { unwaive: allowed } }),
    ];
    doors = new FakeDoorsApi(requirements);
    doors.install();
    const definition = { ...def, doorRequirements: [QUESTIONS_REQUIREMENT] } as unknown as DoorWorkProps['definition'];
    const { container } = renderWithProviders(
      <DoorWork submissionId="r1" requestName="INN-2026-0007" overview={doors.overview} definition={definition} requestAnswers={{ 'strat.problem': 'Staff wait too long.' }} />,
    );
    await screen.findAllByText(/Data intake questions/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it.each([
    ['none', 'Your intake coordinator works on this with you.'],
    [undefined, 'Your analyst works on this with you.'],
  ] as const)('work the person cannot do here names who does it by the request type (routingConfirmation %s)', async (routingConfirmation, words) => {
    doors = new FakeDoorsApi([requirementView({ requirementId: 'data.form', kind: 'externalForm', label: 'Data form' })]);
    doors.install();
    const definition = { ...workspaceDefinition(), doorRequirements: [], workflow: { routingConfirmation } } as unknown as DoorWorkProps['definition'];
    renderWithProviders(<DoorWork submissionId="r1" requestName="ITR-2026-0001" overview={doors.overview} definition={definition} requestAnswers={{}} workStartsOpen />);
    expect(await screen.findByText(words)).toBeInTheDocument();
  });

  it('does not repeat the blocked reason above the list by default (the page says it beside the blocked control)', async () => {
    const def = withDoorView(workspaceDefinition(), 'sectioned');
    doors = new FakeDoorsApi([requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake questions', viewId: 'doorv', actions: { saveAnswers: allowed } })]);
    doors.install();
    const definition = { ...def, doorRequirements: [QUESTIONS_REQUIREMENT] } as unknown as DoorWorkProps['definition'];
    renderWithProviders(
      <DoorWork submissionId="r1" requestName="ITR-2026-0001" overview={doors.overview} definition={definition} requestAnswers={{}} blockedReasons={['Data sign-off needs: Data questions answered']} />,
    );
    await screen.findAllByText(/Data intake questions/);
    expect(screen.queryByText('Not ready yet')).toBeNull();
    expect(screen.queryByText(/Data sign-off needs/)).toBeNull();
    expect(screen.queryByText(/ITR-2026-0001/)).toBeNull();
  });
});
