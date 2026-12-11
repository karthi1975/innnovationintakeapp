// Library item `security.irq` (ARCH §4.4): the Inherent Risk Questionnaire is a ServiceNow form owned by the
// Information Security Office. The app tracks it and shows existing answers to copy across. No contact, link or person is set here.
import { undecidedSettings, type LibraryItem } from './common.ts';
import type { CarryOverRow, ExternalFormRequirement } from '../doors.ts';

export const IRQ_REQUIREMENT_ID = 'security.irq';
const pick = 'Pick the matching option yourself';

/** ARCH §4.4 table. The app does not convert answers to the IRQ's options, so rows with options say so. */
export const IRQ_CARRY_OVER: CarryOverRow[] = [
  { externalLabel: 'Information system', from: ['basics.title'] },
  { externalLabel: 'Information system description', from: ['basics.description'] },
  { externalLabel: 'Do you have a signed contract with the vendor?', from: ['fact.hasAgreement'] },
  { externalLabel: 'Does this information system interface with other systems?', from: ['fact.hasIntegration', 'tech.integrations'] },
  { externalLabel: 'Approximate number of users', from: ['door.usersSupported'], note: pick },
  { externalLabel: 'Types of users', from: ['basics.beneficiaries'], note: pick },
  { externalLabel: 'Restricted data: PHI', from: ['sec.phi'] },
  { externalLabel: 'Is this a cloud service?', from: ['tech.infrastructure'] },
  { externalLabel: 'Who maintains the information system?', from: ['ops.ownership'], note: pick },
  { externalLabel: 'Regulatory compliance', from: ['sec.regulatory'], note: pick },
  { externalLabel: 'Recovery time / recovery point', from: ['ops.dr'], note: pick },
];

export const IRQ_REQUIREMENT: ExternalFormRequirement = {
  kind: 'externalForm',
  id: IRQ_REQUIREMENT_ID,
  domain: 'security',
  label: 'Inherent Risk Questionnaire (IRQ)',
  purpose: 'The Information Security Office assesses inherent risk through this form in the IT Portal. The app tracks it and shows answers already given so they are not retyped.',
  status: 'inactive',
  settings: undecidedSettings(),
  contact: null,
  source: 'IRQ-questions.md; UU Catalog Item - IRQ.pdf',
  openQuestions: ['O-22'],
  system: 'ServiceNow (IT Portal)',
  formOwner: 'Information Security Office',
  ownerContact: null,
  helpContact: null,
  formUrl: null,
  referenceLabel: 'Request number',
  statusOptions: [
    { id: 'notStarted', label: 'Not started' },
    { id: 'submitted', label: 'Submitted' },
    { id: 'inReview', label: 'In review' },
    { id: 'completed', label: 'Completed' },
  ],
  completeStatusIds: ['completed'],
  carryOver: IRQ_CARRY_OVER,
};

export const SECURITY_IRQ: LibraryItem = {
  id: 'security.irq',
  label: 'Inherent Risk Questionnaire (IRQ) tracker',
  description: 'Tracks the IRQ in ServiceNow (status, request number, link) and shows existing answers to copy. It does not ask the IRQ in the app.',
  requires: ['door-shared'],
  edits: [{ op: 'add', collection: 'doorRequirement', item: IRQ_REQUIREMENT }],
};
