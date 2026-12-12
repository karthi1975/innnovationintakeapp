// Library item `required-documents` (ARCH §4.3): document kinds, the HECVAT result view, and the required-document requirements.
// The HECVAT outcome options are a PROPOSAL; Security confirms them.
import { addQuestion, addSection, addView, doorQuestion, doorView, opts, undecidedSettings, type LibraryItem } from './common.ts';
import type { DefinitionEdit } from '../edits.ts';
import type { DocumentKind, RequiredDocumentRequirement } from '../doors.ts';

export const DOCUMENTS_SECTION_ID = 'doorDocuments';
export const HECVAT_RESULT_VIEW_ID = 'doorHecvatResult';

export const DOCUMENT_KINDS: DocumentKind[] = [
  {
    id: 'hecvat',
    label: 'HECVAT 4.1.6 (completed by the vendor)',
    description: 'The vendor fills in the HECVAT workbook. One upload serves every IT domain that needs it.',
    acceptedExtensions: ['xlsx'],
    templateUrl: null,
    extractor: 'hecvat4',
    contact: null,
  },
  {
    id: 'contract',
    label: 'Contract',
    description: 'The signed or draft contract with the vendor.',
    acceptedExtensions: ['pdf', 'docx'],
    templateUrl: null,
    extractor: 'generic',
    contact: null,
  },
  {
    id: 'quote',
    label: 'Quote or RFP response',
    description: 'A vendor quote or a response to a request for proposal.',
    acceptedExtensions: ['pdf', 'docx', 'xlsx'],
    templateUrl: null,
    extractor: 'generic',
    contact: null,
  },
];

const required = (id: string, domain: string, label: string, purpose: string, documentKindId: string, source: string, openQuestions: string[], withResult: boolean): RequiredDocumentRequirement => ({
  kind: 'requiredDocument',
  id,
  domain,
  label,
  purpose,
  status: 'inactive',
  settings: undecidedSettings(),
  contact: null,
  source,
  openQuestions,
  documentKindId,
  minFiles: 1,
  ...(withResult ? { resultViewId: HECVAT_RESULT_VIEW_ID } : {}),
  allowRecordedElsewhere: null,
});

const hecvat = (domain: string, label: string): RequiredDocumentRequirement =>
  required(`${domain}.hecvat`, domain, label, 'The vendor-completed HECVAT shows how the vendor handles security, privacy and compliance. It is needed only when there is a vendor.', 'hecvat', 'Intake Flow (2).xlsx; HECVAT416.xlsx', ['O-23'], true);

export const REQUIRED_DOCUMENT_REQUIREMENTS: RequiredDocumentRequirement[] = [
  hecvat('security', 'HECVAT for Security'),
  hecvat('compliance', 'HECVAT for Compliance'),
  hecvat('applications', 'HECVAT for Portfolio'),
  required('legal.contract', 'legal', 'Contract for Legal', 'Legal reviews the contract with the vendor.', 'contract', 'Intake Flow (2).xlsx', ['O-23'], false),
  required('architecture.quote', 'architecture', 'Quote or RFP response for Architecture', 'Architecture reviews the vendor quote or the response to the request for proposal.', 'quote', 'Intake Flow (2).xlsx', ['O-23'], false),
];

const edits: DefinitionEdit[] = [
  ...DOCUMENT_KINDS.map((item): DefinitionEdit => ({ op: 'add', collection: 'documentKind', item })),
  addSection({ id: DOCUMENTS_SECTION_ID, title: 'Document results' }),
  addQuestion(
    doorQuestion({
      id: 'door.hecvatOutcome',
      sectionId: DOCUMENTS_SECTION_ID,
      label: 'What is the outcome of the HECVAT review?',
      type: 'singleChoice',
      options: opts(['acceptable', 'Acceptable'], ['acceptableWithConditions', 'Acceptable with conditions'], ['notAcceptable', 'Not acceptable']),
      source: 'HECVAT416.xlsx',
    }),
  ),
  addQuestion(doorQuestion({ id: 'door.hecvatNotes', sectionId: DOCUMENTS_SECTION_ID, label: 'What notes go with the HECVAT outcome?', type: 'longText', source: 'HECVAT416.xlsx' })),
  addView(doorView(HECVAT_RESULT_VIEW_ID, 'HECVAT result', ['door.hecvatOutcome', 'door.hecvatNotes'])),
  ...REQUIRED_DOCUMENT_REQUIREMENTS.map((item): DefinitionEdit => ({ op: 'add', collection: 'doorRequirement', item })),
];

export const REQUIRED_DOCUMENTS: LibraryItem = {
  id: 'required-documents',
  label: 'Required documents (HECVAT, contract, quote)',
  description: 'Document kinds and the required-document requirements: a HECVAT for Security, Compliance and Portfolio, a contract for Legal, and a quote or RFP response for Architecture.',
  requires: [],
  edits,
};
