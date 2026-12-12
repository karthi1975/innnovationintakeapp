// Direct accessibility checks for the IT domain editor components: the area, a requirement of each of the four kinds, the
// document template, the library import and the table columns editor. The screen-level checks in pages/Admin/Doors.test.tsx
// stay; these show a violation at the component that causes it.
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { Definition } from '@intake/shared/definitions/types';
import type { ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { withDoors, REQUIREMENTS } from '../../../test/doorsAdminFixture.ts';
import { innovationDefinition } from '../../../test/fakeAdminApi.ts';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { ContactFields } from './ContactFields.tsx';
import { DocumentKindEditor } from './DocumentKindEditor.tsx';
import { DoorOverview } from './DoorOverview.tsx';
import { DoorsArea, type DoorsAreaProps } from './DoorsArea.tsx';
import { EntityChecks } from './EntityChecks.tsx';
import { LibraryImport } from './LibraryImport.tsx';
import { RequirementEditor } from './RequirementEditor.tsx';
import { SettingsEditor } from './SettingsEditor.tsx';
import { TableColumnsEditor } from './TableColumnsEditor.tsx';
import { TemplateEditor } from './TemplateEditor.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const def: Definition = withDoors(innovationDefinition());
const common = {
  definition: def,
  send: async () => true,
  checks: { errors: [], warnings: [] },
  answers: {},
  onAnswerChange: () => undefined,
  explainOnServer: async (): Promise<ExplainResponse> => ({ result: true, summary: 'It applies.', leaves: [] }),
};

describe('IT domain editor components pass axe', () => {
  it.each(REQUIREMENTS.map((r) => [r.kind, r.id] as const))('RequirementEditor, a %s requirement (%s)', async (_kind, id) => {
    const requirement = def.doorRequirements!.find((r) => r.id === id)!;
    const { container } = renderWithProviders(<RequirementEditor {...common} requirement={requirement} onRemoved={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it.each<[string, DoorsAreaProps['selection']]>([
    ['an IT domain', { area: 'door', id: 'd1' }],
    ['a requirement', { area: 'doorRequirement', id: 'd1.irq' }],
    ['the document kinds', { area: 'documentKinds' }],
    ['a document kind', { area: 'documentKind', id: 'hecvat' }],
  ])('DoorsArea, %s', async (_name, selection) => {
    const { container } = renderWithProviders(<DoorsArea {...common} selection={selection} typeId="innovation" onSelect={() => undefined} onImported={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('LibraryImport', async () => {
    const { container } = renderWithProviders(<LibraryImport typeId="innovation" definition={def} onImported={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('TemplateEditor', async () => {
    const produced = def.doorRequirements!.find((r) => r.kind === 'producedDocument') as ProducedDocumentRequirement;
    const { container } = renderWithProviders(<TemplateEditor template={produced.template} questions={def.questions} onChange={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('TableColumnsEditor', async () => {
    const { container } = renderWithProviders(
      <TableColumnsEditor
        columns={[
          { id: 'c1', label: 'System', type: 'shortText', maxLength: 80 },
          { id: 'c2', label: 'Notes', type: 'longText' },
        ]}
        maxRows={5}
        onColumns={() => undefined}
        onMaxRows={() => undefined}
      />,
    );
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('ContactFields, empty and filled', async () => {
    const empty = renderWithProviders(<ContactFields label="Form owner" value={null} onCommit={() => undefined} />);
    expect(await axe(empty.container, noContrast)).toHaveNoViolations();
    empty.unmount();
    const filled = renderWithProviders(<ContactFields label="Form owner" value={{ name: 'Example Desk', email: 'desk@example.org', role: 'Intake' }} onCommit={() => undefined} onRemove={() => undefined} removeLabel="Remove contact" />);
    expect(await axe(filled.container, noContrast)).toHaveNoViolations();
  });

  it('DocumentKindEditor', async () => {
    const { container } = renderWithProviders(<DocumentKindEditor kind={def.documentKinds![0]!} definition={def} send={common.send} checks={common.checks} onRemoved={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it.each(REQUIREMENTS.map((r) => [r.kind, r.id] as const))('SettingsEditor, a %s requirement (%s)', async (_kind, id) => {
    const requirement = def.doorRequirements!.find((r) => r.id === id)!;
    const { container } = renderWithProviders(<SettingsEditor requirement={requirement} definition={def} send={common.send} answers={{}} onAnswerChange={() => undefined} explainOnServer={common.explainOnServer} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('DoorOverview', async () => {
    const { container } = renderWithProviders(<DoorOverview domain="d1" definition={def} send={common.send} checks={common.checks} onSelect={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('EntityChecks, with a problem listed and with none', async () => {
    const issue = { rule: 'door-setting-undecided', severity: 'error', message: 'The “Risk form” is switched on, but a setting is not decided.', path: 'x', entity: { kind: 'door requirement', id: 'd1.irq' } } as never;
    const withIssue = renderWithProviders(<EntityChecks checks={{ errors: [issue], warnings: [] }} kind="doorRequirement" id="d1.irq" label="Risk form" />);
    expect(await axe(withIssue.container, noContrast)).toHaveNoViolations();
    withIssue.unmount();
    const none = renderWithProviders(<EntityChecks checks={common.checks} kind="doorRequirement" id="d1.irq" label="Risk form" />);
    expect(await axe(none.container, noContrast)).toHaveNoViolations();
  });
});
