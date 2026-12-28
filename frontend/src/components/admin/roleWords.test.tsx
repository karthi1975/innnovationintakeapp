// The form editor names the `ba` role as the form's own people do: the intake coordinator on the IT request, the business analyst on the older types.
import { INNOVATION_DEFINITION, IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { SettingsEditor } from './doors/SettingsEditor.tsx';
import { WorkflowView } from './ReadOnlyAreas.tsx';

const settings = (definition: typeof IT_REQUEST_DEFINITION, requirement: NonNullable<(typeof IT_REQUEST_DEFINITION)['doorRequirements']>[number]) =>
  renderWithProviders(
    <SettingsEditor requirement={requirement} definition={definition} send={() => Promise.resolve(true)} answers={{}} onAnswerChange={() => undefined} explainOnServer={() => Promise.reject(new Error('not used'))} />,
  );

describe('who a step or a requirement is for, in the form editor', () => {
  it('the workflow of the IT request', () => {
    renderWithProviders(<WorkflowView definition={IT_REQUEST_DEFINITION} />);
    expect(document.body.textContent).toContain('the intake coordinator');
    expect(document.body.textContent).not.toMatch(/analyst/i);
  });
  it('the workflow of the Innovation request', () => {
    renderWithProviders(<WorkflowView definition={INNOVATION_DEFINITION} />);
    expect(document.body.textContent).toContain('the business analyst');
  });
  it('who does the work of a requirement', () => {
    const requirement = IT_REQUEST_DEFINITION.doorRequirements![0]!;
    const { unmount } = settings(IT_REQUEST_DEFINITION, requirement);
    expect(screen.getByRole('checkbox', { name: 'The intake coordinator' })).toBeInTheDocument();
    unmount();
    settings(INNOVATION_DEFINITION, requirement);
    expect(screen.getByRole('checkbox', { name: 'The business analyst' })).toBeInTheDocument();
  });
});
