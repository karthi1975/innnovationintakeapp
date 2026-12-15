// Library item `security-irq-questions` (ARCH-domain-request-types §3.2): the Inherent Risk Questionnaire as questions the app asks.
// Wording, options and required marks are the form's (`docs/reference/IRQ-questions.md`). Option ids are the camelCase of the label.
// The questions are door questions here; composing a domain type moves them into a request view (scope changes only).
// The requester fields, and the email and department fields the person picker fills, are not asked (the app holds them).
import { addQuestion, addSection, addView, doorQuestion, doorView, opts, undecidedSettings, type LibraryItem } from './common.ts';
import type { DefinitionEdit } from '../edits.ts';
import type { Option } from '../types.ts';

export const IRQ_QUESTIONS_REQUIREMENT_ID = 'security.irqQuestions';
export const IRQ_QUESTIONS_VIEW_ID = 'doorIrqQuestions';
const SOURCE = 'IRQ-questions.md; UU Catalog Item - IRQ.pdf';

const camel = (label: string): string => {
  const words = label.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const id = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join('');
  return /^[0-9]/.test(id) ? `o${id}` : id;
};
const optionsOf = (...labels: string[]): Option[] => opts(...labels.map((l): [string, string] => [camel(l), l]));

interface Sec {
  id: string;
  title: string;
  intro?: string;
}
const SECTIONS: Sec[] = [
  { id: 'irqDepartmentHead', title: 'Department head information' },
  { id: 'irqItSupport', title: 'IT support information' },
  { id: 'irqSystem', title: 'Information system questions' },
  { id: 'irqBasic', title: 'Basic system information' },
  { id: 'irqRestricted', title: 'Restricted data', intro: 'Restricted data the system creates, maintains, processes or transmits.' },
  { id: 'irqSensitive', title: 'Sensitive data', intro: 'Sensitive data the system creates, maintains, processes or transmits.' },
  { id: 'irqClassification', title: 'Data classification and encryption' },
  { id: 'irqRegulatory', title: 'Regulatory compliance', intro: 'Is the information system subject to any of the following?' },
  { id: 'irqSecurity', title: 'Information system security' },
  { id: 'irqAccess', title: 'Access, logging, change, backup' },
];

type Kind = 'yesNo' | 'person' | 'singleChoice' | 'multiChoice';
const ask = (section: string, id: string, label: string, type: Kind, extra: { options?: string[]; required?: boolean } = {}) =>
  addQuestion(
    doorQuestion({
      id: `irq.${id}`,
      sectionId: section,
      label,
      type,
      ...(extra.options ? { options: optionsOf(...extra.options) } : {}),
      ...(extra.required === false ? {} : { required: true }),
      ...(type === 'person' ? { aiExcluded: true as const } : {}),
      pageGroup: section,
      source: SOURCE,
    }),
  );
const yesNos = (section: string, rows: [string, string][]) => rows.map(([id, label]) => ask(section, id, label, 'yesNo'));

const who = ['IT Support Contact (see IT Support Information at top)', 'UIT/ITS', 'Vendor', 'Other'];

const questionEdits: DefinitionEdit[] = [
  ask('irqDepartmentHead', 'departmentHead', 'Department Head for the Information System', 'person', { required: false }),
  ask('irqItSupport', 'itSupport', 'IT Support for the Information System', 'person'),
  ask('irqSystem', 'entities', 'Which entities will utilize this information system?', 'multiChoice', { options: ['Campus', 'Hospitals and Clinics', 'Health Sciences'] }),
  ask('irqSystem', 'importance', 'Importance of information system', 'singleChoice', {
    options: ['Not important', 'Somewhat important', 'Important', 'Very important', 'Critically important'],
  }),
  ask('irqSystem', 'recoveryTime', 'Recovery time', 'singleChoice', { options: ['1 - Shortest Recovery Time', '2', '3', '4', '5 - Longest Recovery Time'] }),
  ask('irqSystem', 'recoveryPoint', 'Recovery point objectives', 'singleChoice', { options: ['1 - Shortest Recovery Point', '2', '3', '4', '5 - Longest Recovery Point'] }),
  ask('irqSystem', 'administrators', 'Number of administrators', 'singleChoice', { options: ['0 - 4', '5 - 10', '11+'] }),
  ...yesNos('irqSystem', [
    ['signedContract', 'Do you have a signed contract with the vendor?'],
    ['inProduction', 'Is this information system currently in production?'],
    ['interfaces', 'Does this information system interface with other systems?'],
    ['onUniversityProperty', 'Is the information system physically located in a building on University (Hospital/Campus/etc.) property?'],
  ]),
  ask('irqSystem', 'dataEntry', 'How is data/information entered into this information system?', 'multiChoice', { options: ['API', 'Manual entry', 'Other'] }),
  ask('irqBasic', 'userCount', 'Select the approximate number of users who will access this information system', 'singleChoice', {
    options: ['1 - 25', '26 - 100', '101 - 5,000', '5,001 - 10,000', '10,001+'],
  }),
  ask('irqBasic', 'userTypes', 'Select all the types of users who access this information system', 'multiChoice', {
    options: [
      'Business Associates/Other Affiliates',
      'Contractors/Temporary/Non-Employee Users',
      'Employees/Faculty/Staff',
      'Patients',
      'Students',
      'Vendor/Technical Support',
    ],
  }),
  ask(
    'irqBasic',
    'architecture',
    'What type of architecture does this information system employ? If it is more than one type, please select the highest level of exposure of access',
    'singleChoice',
    { options: ['Single-Workstation Install', 'Intranet-Only Client/Server', 'Intranet-Only Web', 'Internet-Facing Client/Server', 'Internet-Facing Web Application'] },
  ),
  ask('irqBasic', 'recordCount', 'Select the approximate number of individual data records stored on this information system', 'singleChoice', {
    options: ['0 - 499', '500 - 10,000', '10,001 - 100,000', '100,001+'],
  }),
  ...yesNos('irqRestricted', [
    ['restrictedPii', 'PII - Personally Identifiable Information'],
    ['restrictedPhi', 'PHI - Protected Health Information'],
    ['restrictedPci', 'PCI - Payment Card Industry Data'],
    ['restrictedFinancial', 'Financial Information'],
    ['restrictedDonor', 'Donor Information'],
    ['restrictedAuthentication', 'Authentication Information'],
  ]),
  ...yesNos('irqSensitive', [
    ['sensitiveIp', 'Intellectual Property'],
    ['sensitiveDnpaai', 'DNPAAI - Designated Non-Public Academic Activity Information'],
    ['sensitiveEmployee', 'Employee Information'],
    ['sensitiveStudent', 'Student Information'],
    ['sensitiveLitigation', 'Current Litigation Materials'],
    ['sensitiveContracts', 'Contracts'],
    ['sensitiveBuilding', 'Physical Building and Utilities Detail Documentation'],
  ]),
  ...yesNos('irqClassification', [
    ['encryptAtRest', 'Does the information system encrypt data at rest?'],
    ['transmitOutside', 'Does the information system transmit University data outside the University network?'],
    ['cloudService', 'Is this a cloud service?'],
    ['sensitiveInNonProd', 'Is restricted or sensitive data in any development, testing, or QA environments?'],
  ]),
  ...yesNos('irqRegulatory', [
    ['regContractual', 'Contractual obligations'],
    ['regCui', 'CUI'],
    ['regFedramp', 'FedRAMP/GovRAMP'],
    ['regFerpa', 'FERPA'],
    ['regFisma', 'FISMA'],
    ['regHipaa', 'HIPAA'],
    ['regPciDss', 'PCI DSS'],
    ['regOther', 'Other'],
  ]),
  ask('irqSecurity', 'maintainedBy', 'Who maintains the information system?', 'singleChoice', { options: who }),
  ask('irqSecurity', 'configuredBy', 'Who configures the information system?', 'singleChoice', { options: who }),
  ask('irqSecurity', 'operatingSystems', 'What operating system(s) does the information system use?', 'multiChoice', {
    options: [
      'Linux',
      'macOS 13 or newer',
      'macOS 12 or older',
      'Windows 11',
      'Windows 10',
      'Windows 8.1, 7, XP or older',
      'Windows Server 2022 or newer',
      'Windows Server 20H2 or older',
      'Other',
    ],
  }),
  ask('irqSecurity', 'systemKind', 'What kind of information system is this?', 'singleChoice', {
    options: ['Software as a service (SaaS)', 'Other', 'On-premise system', 'Medical device'],
  }),
  ...yesNos('irqSecurity', [['outsourcedDevelopment', 'Is the software development for this information system being outsourced?']]),
  ...yesNos('irqAccess', [
    ['usesSso', "Does the information system use the University's single sign-on (SSO)?"],
    ['createsLogs', 'Does this information system create logs?'],
    ['environmentsSeparated', 'Are test, development, and production environments physically, logically, or virtually separated?'],
    ['backupsPerRequirements', 'Are backups maintained per regulatory or contractual requirements?'],
    ['backupsInPlace', 'Are backups in place?'],
  ]),
];

const questionIds = questionEdits.map((e) => {
  if (e.op !== 'add' || e.collection !== 'question') throw new Error('irqQuestions: expected a question edit');
  return e.item.id;
});

const edits: DefinitionEdit[] = [
  ...SECTIONS.map(({ id, title, intro }) => addSection({ id, title, ...(intro ? { intro } : {}) })),
  ...questionEdits,
  addView(doorView(IRQ_QUESTIONS_VIEW_ID, 'Inherent Risk Questionnaire', questionIds)),
  {
    op: 'add',
    collection: 'doorRequirement',
    item: {
      kind: 'questions',
      id: IRQ_QUESTIONS_REQUIREMENT_ID,
      domain: 'security',
      label: 'Inherent Risk Questionnaire questions',
      purpose: 'The Information Security Office questions that measure the inherent risk of an information system, asked in the app.',
      status: 'inactive',
      settings: undecidedSettings(),
      contact: null,
      source: SOURCE,
      openQuestions: ['O-22'],
      viewId: IRQ_QUESTIONS_VIEW_ID,
    },
  },
];

export const SECURITY_IRQ_QUESTIONS: LibraryItem = {
  id: 'security-irq-questions',
  label: 'IRQ questions',
  description: 'The 51 Inherent Risk Questionnaire questions the app asks (the requester and contact fields it already holds are left out).',
  requires: ['door-shared'],
  edits,
};
