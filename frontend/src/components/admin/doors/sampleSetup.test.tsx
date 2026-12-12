// L06: the admin area marks each sample item and shows the lint warning in words.
import type { Definition } from '@intake/shared/definitions/types';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { withDoors } from '../../../test/doorsAdminFixture.ts';
import { innovationDefinition } from '../../../test/fakeAdminApi.ts';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { SAMPLE_BADGE_TEXT } from '../../doors/doorWords.ts';
import { DoorOverview } from './DoorOverview.tsx';
import { RequirementEditor } from './RequirementEditor.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const base = withDoors(innovationDefinition());
const def: Definition = {
  ...base,
  doorRequirements: base.doorRequirements!.map((r) => (r.id === 'd1.irq' ? { ...r, sampleSetup: true as const } : r)),
  doorProfiles: base.doorProfiles!.map((p) => ({ ...p, sampleSetup: true as const, openQuestions: ['O-19'] })),
};
const warning = (message: string, kind: string, id: string) => ({ rule: 'door-sample-setup', severity: 'warning', message, path: 'x', entity: { kind, id } }) as never;
const checks = {
  errors: [],
  warnings: [
    warning('“Risk form” is SAMPLE SET-UP, not a decision. Its values are made up for local testing.', 'door requirement', 'd1.irq'),
    warning('The profile of IT domain "d1" is SAMPLE SET-UP, not a decision. Its contacts and guidance are made up for local testing.', 'door profile', 'd1'),
  ],
};
const send = async () => true;

describe('admin: sample markers', () => {
  it('marks the profile and each marked requirement in the overview, and no other', () => {
    renderWithProviders(<DoorOverview domain="d1" definition={def} send={send} checks={checks} onSelect={() => undefined} />);
    const guidance = screen.getByRole('group', { name: /Guidance and contacts for/ });
    expect(within(guidance).getByText(SAMPLE_BADGE_TEXT)).toBeInTheDocument();
    expect(within(guidance).getByText(/O-19/)).toHaveTextContent(/who answers/);
    expect(within(guidance).queryByText(/O-19 to O-32/)).toBeNull();
    expect(within(guidance).getByText(/Warning:/)).toBeInTheDocument();
    expect(within(guidance).getByText(/The profile of IT domain/)).toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: /Requirements of/ })).getAllByRole('listitem');
    const risk = items.find((i) => within(i).queryByText('Risk form'));
    expect(within(risk!).getByText(SAMPLE_BADGE_TEXT)).toBeInTheDocument();
    expect(within(risk!).getByText(/SAMPLE SET-UP, not a decision\. Its values/)).toBeInTheDocument();
    const other = items.find((i) => within(i).queryByText('Security intake questions'));
    expect(within(other!).queryByText(SAMPLE_BADGE_TEXT)).toBeNull();
  });
  it('shows nothing new when nothing is marked', () => {
    renderWithProviders(<DoorOverview domain="d1" definition={base} send={send} checks={{ errors: [], warnings: [] }} onSelect={() => undefined} />);
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
  });
  it('marks a marked requirement in its editor, with its open question in words, and not an unmarked one', async () => {
    const common = { definition: def, send, checks, answers: {}, onAnswerChange: () => undefined, explainOnServer: async () => ({ result: true, summary: '', leaves: [] }), onRemoved: () => undefined };
    const r = def.doorRequirements!.find((x) => x.id === 'd1.irq')!;
    const { container, unmount } = renderWithProviders(<RequirementEditor {...common} requirement={r} />);
    expect(screen.getAllByText(SAMPLE_BADGE_TEXT).length).toBeGreaterThan(0);
    expect(screen.getByText(/Still open: O-22 \(whether the IRQ form/)).toBeInTheDocument();
    expect(screen.getByText(/Warning:/)).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    unmount();
    renderWithProviders(<RequirementEditor {...common} requirement={def.doorRequirements!.find((x) => x.id === 'd1.edw')!} />);
    expect(screen.queryByText(SAMPLE_BADGE_TEXT)).toBeNull();
  });
  it('overview is axe clean with markers', async () => {
    const { container } = renderWithProviders(<DoorOverview domain="d1" definition={def} send={send} checks={checks} onSelect={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
