/** Test support: the editor's test definition with a few IT-domain items already published, so a draft starts clean. */
import type { DocumentKind, DoorProfile, DoorRequirement } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { innovationDefinition, type FakeAdminApi } from './fakeAdminApi.ts';

const undecided = { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null };

export const REQUIREMENTS: DoorRequirement[] = [
  { kind: 'questions', id: 'd1.edw', domain: 'd1', label: 'Security intake questions', purpose: 'Security needs these answers before it signs off.', status: 'inactive', settings: { ...undecided }, contact: null, source: 'example.pdf', openQuestions: ['O-21'], viewId: 'dv1' },
  {
    kind: 'externalForm', id: 'd1.irq', domain: 'd1', label: 'Risk form', purpose: 'The form is filled in another system.', status: 'inactive', settings: { ...undecided }, contact: null, source: 'example.pdf', openQuestions: ['O-22'],
    system: 'Example portal', formOwner: 'Example office', ownerContact: null, helpContact: null, formUrl: null, referenceLabel: 'Request number',
    statusOptions: [{ id: 'open', label: 'Open' }, { id: 'done', label: 'Done' }], completeStatusIds: ['done'], carryOver: [{ externalLabel: 'Is it a cloud service?', from: ['q.flag'] }],
  },
  { kind: 'requiredDocument', id: 'd1.hecvat', domain: 'd1', label: 'Vendor security workbook', purpose: 'Shows how the vendor handles security.', status: 'inactive', settings: { ...undecided }, contact: null, source: 'example.xlsx', openQuestions: ['O-23'], documentKindId: 'hecvat', minFiles: 1, allowRecordedElsewhere: null },
  { kind: 'producedDocument', id: 'd2.case', domain: 'd2', label: 'Business case', purpose: 'The governance body reads it.', status: 'inactive', settings: { ...undecided }, contact: null, source: 'example.pdf', openQuestions: ['O-24'], template: { titlePattern: 'Business case for {title}', sections: [{ id: 'sec.one', heading: 'Summary', sources: [{ system: 'title' }] }] } },
];

export const KINDS: DocumentKind[] = [{ id: 'hecvat', label: 'Example workbook file', description: 'Filled in by the vendor.', acceptedExtensions: ['xlsx'], templateUrl: null, extractor: 'none', contact: null }];
export const PROFILES: DoorProfile[] = [{ domain: 'd1', guidance: 'What Security needs.', contacts: [] }];

export function withDoors(def: Definition): Definition {
  return {
    ...def,
    questions: [...def.questions, { id: 'door.scope', sectionId: 's2', label: 'What is in scope?', type: 'longText', groups: [], scope: 'door' }],
    views: [...def.views, { id: 'dv1', title: 'Security questions', questionIds: ['door.scope'], layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'compact', aiEntry: 'none' } }],
    doorRequirements: structuredClone(REQUIREMENTS),
    documentKinds: structuredClone(KINDS),
    doorProfiles: structuredClone(PROFILES),
  };
}

/** Publish the IT-domain items as version 1 so the draft opens with no changes. */
export function seedDoors(fake: FakeAdminApi): void {
  const v = fake.versions.get('innovation')![0]!;
  v.definition = withDoors({ ...innovationDefinition(), version: 1 });
}
