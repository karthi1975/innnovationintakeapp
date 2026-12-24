/** DoorWork hands the form tracker's own version (the one its fields were filled from) to the save, not the latest one read (W14). */
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { ExternalFormRequirement } from '@intake/shared/definitions/doors';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { doorService } from '../../services/doorService.ts';
import { requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DoorWork } from './DoorWork.tsx';

afterEach(() => vi.restoreAllMocks());

const form = {
  id: 'sec.irq', domain: 'security', label: 'IRQ', purpose: 'p', status: 'active', contact: null, source: 'test', kind: 'externalForm',
  settings: { responsible: ['ba'], openIn: ['triage'], blocks: null, appliesWhen: 'always', submitterSees: 'status' },
  system: 'S', formOwner: 'O', ownerContact: null, helpContact: null, formUrl: null, referenceLabel: 'Request number',
  statusOptions: [{ id: 'notStarted', label: 'Not started' }, { id: 'completed', label: 'Completed' }], completeStatusIds: ['completed'], carryOver: [],
} as ExternalFormRequirement;
const overviewAt = (version: number): DoorsOverview => ({
  submissionId: 'r1', audience: 'staff', answers: {}, answerRevs: {}, answersVersion: 1,
  requirements: [requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'IRQ', version, actions: { updateExternalForm: { allowed: true, reasons: [] } } })],
});

it('sends the version the tracker was filled from, even after the overview has been read at a newer one', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(doorService, 'updateExternalForm').mockResolvedValue({} as never);
  let setVersion: (v: number) => void = () => undefined;
  const def = { ...withDoorView(workspaceDefinition(), 'sectioned'), doorRequirements: [form] };
  function Host() {
    const [v, set] = useState(1);
    useEffect(() => {
      setVersion = set;
    }, [set]);
    return <DoorWork submissionId="r1" requestName="INN-1" overview={overviewAt(v)} definition={def as never} requestAnswers={{}} workStartsOpen />;
  }
  renderWithProviders(<Host />);
  await user.click(await screen.findByRole('radio', { name: 'Completed' }));
  await user.type(screen.getByLabelText(/Request number/), 'MINE');
  await act(async () => setVersion(2));
  await user.click(screen.getByRole('button', { name: 'Save status' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  // The version the fields were filled from (1), not the newer one the page has read since (2): the server then refuses it.
  expect(save.mock.calls[0]![2]).toMatchObject({ expectedVersion: 1 });
});
