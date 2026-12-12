// Test fixtures for the door rules. Made-up contacts only (ARCH-door-requirements 3.4).
import type { Contact, DoorRequirement, ExternalFormRequirement, ProducedDocumentRequirement, QuestionsRequirement, RequiredDocumentRequirement } from '../definitions/doors.ts';
import type { Definition } from '../definitions/types.ts';
import type { LintOptions, LintRuleId } from './index.ts';
import { minimalDefinition } from './minimalDefinition.ts';

export interface DoorCase {
  rule: LintRuleId;
  mutate: (d: Definition) => void;
  options?: () => LintOptions;
  /** Other rules this fixture knowingly raises as well. */
  also?: LintRuleId[];
}

export const contact: Contact = { name: 'Example Intake Desk', email: 'intake-desk@example.org' };

const layout = { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } as const;

const settings = () => ({
  responsible: ['reviewer' as const],
  openIn: ['review'],
  blocks: { signOff: true, transitionIds: ['approve'] },
  appliesWhen: 'always' as const,
  submitterSees: 'status' as const,
});

/** Minimal definition plus one decided, active requirement of every kind. Lints clean. */
export function doorBase(): Definition {
  const d = minimalDefinition();
  d.sections.push({ id: 'door.data', title: 'Door questions', order: 2 });
  d.questions.push(
    { id: 'dq.a', sectionId: 'door.data', label: 'Which tables are needed?', type: 'longText', groups: [1], scope: 'door' },
    { id: 'dq.b', sectionId: 'door.data', label: 'What was the outcome?', type: 'shortText', groups: [1], scope: 'door' },
  );
  d.views.push({ id: 'dv1', title: 'Warehouse intake', questionIds: ['dq.a'], layout }, { id: 'dv2', title: 'Document outcome', questionIds: ['dq.b'], layout });
  const q: QuestionsRequirement = { id: 'r.q', kind: 'questions', domain: 'd1', label: 'Warehouse intake questions', purpose: 'Needed to scope the work.', status: 'active', settings: settings(), contact, source: 'test', viewId: 'dv1' };
  const doc: RequiredDocumentRequirement = { id: 'r.doc', kind: 'requiredDocument', domain: 'd1', label: 'Security questionnaire', purpose: 'Evidence of vendor security.', status: 'active', settings: settings(), contact, source: 'test', documentKindId: 'k1', minFiles: 1, resultViewId: 'dv2', allowRecordedElsewhere: false };
  const ext: ExternalFormRequirement = {
    id: 'r.ext', kind: 'externalForm', domain: 'd1', label: 'Outside risk form', purpose: 'The security office needs it.', status: 'active', settings: settings(), contact: null, source: 'test',
    system: 'Example Portal', formOwner: 'Example Office', ownerContact: contact, helpContact: null, formUrl: 'https://example.org/form', referenceLabel: 'Request number',
    statusOptions: [{ id: 'sent', label: 'Sent' }, { id: 'done', label: 'Done' }], completeStatusIds: ['done'], carryOver: [{ externalLabel: 'Project name', from: ['q.name'] }],
  };
  const pd: ProducedDocumentRequirement = {
    id: 'r.pd', kind: 'producedDocument', domain: 'd1', label: 'Business case', purpose: 'The committee reads it.', status: 'active', settings: settings(), contact, source: 'test',
    template: { titlePattern: 'Business case for {title}', sections: [{ id: 'sec1', heading: 'Summary', sources: [{ answer: 'q.name' }] }] },
  };
  d.doorRequirements = [q, doc, ext, pd];
  d.documentKinds = [{ id: 'k1', label: 'Security questionnaire', description: 'Completed by the vendor.', acceptedExtensions: ['pdf'], templateUrl: '/templates/security.xlsx', extractor: 'none', contact }];
  d.doorProfiles = [{ domain: 'd1', guidance: 'Start here.', contacts: [contact] }];
  return d;
}

const req = <T extends DoorRequirement>(d: Definition, id: string): T => d.doorRequirements!.find((r) => r.id === id) as T;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loose = (v: unknown) => v as Record<string, any>;
const tableQ = (d: Definition, extra: Record<string, unknown>) => {
  d.questions.splice(6, 0, { id: 'q.tbl', sectionId: 's1', label: 'List the systems involved', type: 'table', groups: [1], columns: [{ id: 'c1', label: 'System', type: 'shortText' }], constraints: { maxRows: 5 }, ...extra } as never);
  d.views[0]!.questionIds.push('q.tbl');
};

/** One failing fixture per rule; each must raise exactly its own rule. */
export const doorCases: DoorCase[] = [
  { rule: 'door-setting-undecided', mutate: (d) => void (req(d, 'r.q').settings.openIn = null) },
  { rule: 'door-setting-undecided', mutate: (d) => void (req<RequiredDocumentRequirement>(d, 'r.doc').allowRecordedElsewhere = null) },
  { rule: 'door-unknown-reference', mutate: (d) => void (req(d, 'r.q').domain = 'nowhere') },
  {
    rule: 'door-unknown-reference',
    mutate: (d) => {
      d.doorRequirements!.push({ ...req<QuestionsRequirement>(d, 'r.q'), id: 'r.q2' });
      req<QuestionsRequirement>(d, 'r.q').viewId = 'nope';
    },
  },
  {
    rule: 'door-unknown-reference',
    mutate: (d) => {
      d.doorRequirements!.push({ ...req<RequiredDocumentRequirement>(d, 'r.doc'), id: 'r.doc2' });
      req<RequiredDocumentRequirement>(d, 'r.doc').documentKindId = 'nope';
    },
  },
  { rule: 'door-unknown-reference', mutate: (d) => void (req(d, 'r.q').settings.openIn = ['nope']) },
  { rule: 'door-unknown-reference', mutate: (d) => void (req(d, 'r.q').settings.blocks = { signOff: true, transitionIds: ['nope'] }) },
  { rule: 'door-unknown-reference', mutate: (d) => void (req<ProducedDocumentRequirement>(d, 'r.pd').template.sections[0]!.sources = [{ answer: 'q.ghost' }]) },
  { rule: 'door-unknown-reference', mutate: (d) => void (req<ExternalFormRequirement>(d, 'r.ext').carryOver[0]!.from = ['q.ghost']) },
  { rule: 'door-question-scope', mutate: (d) => d.views[0]!.questionIds.push('dq.b') },
  { rule: 'door-question-scope', mutate: (d) => d.views.find((v) => v.id === 'dv1')!.questionIds.push('q.name') },
  {
    rule: 'door-question-read-by-request',
    also: ['condition-forward-reference'],
    mutate: (d) => void (d.questions.find((q) => q.id === 'q.detail')!.visibleWhen = { answered: { answer: 'dq.a' } }),
  },
  {
    rule: 'door-question-read-by-request',
    mutate: (d) => void d.workflow.transitions.find((t) => t.id === 'return')!.requires.push({ condition: { answered: { answer: 'dq.a' } } }),
  },
  { rule: 'door-question-order', mutate: (d) => void (d.sections.find((s) => s.id === 'door.data')!.order = 0) },
  { rule: 'door-open-in-terminal', mutate: (d) => void (req(d, 'r.q').settings.openIn = ['review', 'done']) },
  { rule: 'door-gate-unsatisfiable', mutate: (d) => void (req(d, 'r.q').settings.blocks = { signOff: false, transitionIds: ['submit'] }) },
  { rule: 'door-reviewer-before-review', mutate: (d) => void (req(d, 'r.q').settings.openIn = ['draft', 'review']) },
  { rule: 'door-produced-document-submitter', also: ['door-shared-visibility'], mutate: (d) => void (req(d, 'r.pd').settings.responsible = ['submitter', 'reviewer']) },
  { rule: 'door-produced-document-submitter', mutate: (d) => { const r = req(d, 'r.pd'); r.settings.responsible = ['submitter']; r.settings.submitterSees = 'nothing'; } },
  { rule: 'door-shared-visibility', mutate: (d) => { const r = req(d, 'r.q'); r.settings.responsible = ['submitter', 'ba']; r.settings.submitterSees = 'nothing'; } },
  { rule: 'door-shared-visibility', mutate: (d) => { const r = req(d, 'r.q'); r.settings.responsible = ['reviewer', 'submitter']; r.settings.submitterSees = 'status'; } },
  {
    // One question in the views of a requirement only the owner answers and one only staff answer: shared, so both must show content.
    rule: 'door-shared-visibility',
    mutate: (d) => {
      d.doorRequirements!.push({ ...req<QuestionsRequirement>(d, 'r.q'), id: 'r.q2', label: 'Owner copy', settings: { ...req(d, 'r.q').settings, responsible: ['submitter'], submitterSees: 'statusAndContent' } });
    },
  },
  { rule: 'external-form-url', mutate: (d) => void (req<ExternalFormRequirement>(d, 'r.ext').formUrl = 'http://example.org/form') },
  { rule: 'external-form-url', mutate: (d) => void (d.documentKinds![0]!.templateUrl = 'ftp://example.org/blank') },
  { rule: 'external-form-status', mutate: (d) => void (req<ExternalFormRequirement>(d, 'r.ext').completeStatusIds = []) },
  { rule: 'external-form-status', mutate: (d) => void (req<ExternalFormRequirement>(d, 'r.ext').completeStatusIds = ['ghost']) },
  { rule: 'contact-invalid', mutate: (d) => void (req(d, 'r.q').contact = { name: 'Example Desk', email: 'not-an-email' }) },
  { rule: 'contact-invalid', mutate: (d) => void (d.doorProfiles![0]!.contacts = [{ name: '   ', email: 'a@example.org' }]) },
  { rule: 'door-contact-missing', mutate: (d) => { req(d, 'r.q').contact = null; d.doorProfiles![0]!.contacts = []; } },
  { rule: 'door-duplicate-label', mutate: (d) => void (d.questions.find((q) => q.id === 'dq.a')!.label = 'What is the project called?') },
  { rule: 'document-kind-unused', mutate: (d) => d.documentKinds!.push({ ...d.documentKinds![0]!, id: 'k2' }) },
  { rule: 'table-columns', mutate: (d) => tableQ(d, { columns: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, label: `Col ${i}`, type: 'shortText' })) }) },
  { rule: 'table-columns', mutate: (d) => tableQ(d, { columns: [{ id: 'c1', label: 'A', type: 'shortText' }, { id: 'c1', label: 'B', type: 'shortText' }] }) },
  { rule: 'table-columns', mutate: (d) => void (loose(d.questions[0]).columns = [{ id: 'c1', label: 'A', type: 'shortText' }]) },
  { rule: 'table-columns', mutate: (d) => tableQ(d, { constraints: { maxRows: 50 } }) },
  { rule: 'table-columns-missing', mutate: (d) => tableQ(d, { columns: [] }) },
  { rule: 'table-columns-missing', mutate: (d) => tableQ(d, { constraints: {} }) },
  { rule: 'table-columns-missing', mutate: (d) => tableQ(d, { columns: [{ id: 'c1', label: ' ', type: 'shortText' }] }) },
  { rule: 'ai-documents-not-scoring', mutate: (d) => void (d.aiTasks[0]!.documentKindIds = ['k1']) },
  {
    rule: 'ai-door-draft-domain',
    mutate: (d) => d.aiTasks.push({ kind: 'doorDraft', roles: ['ba'], stages: ['review'], sourceViewIds: ['v1'], targetViewId: 'dv1', domains: ['d1', 'd2'] }),
  },
  {
    rule: 'ai-door-draft-domain',
    mutate: (d) => d.aiTasks.push({ kind: 'doorDraft', roles: ['ba'], stages: ['review'], sourceViewIds: ['v1'], targetViewId: 'v1', domains: ['d1'] }),
  },
  { rule: 'template-empty', mutate: (d) => void (req<ProducedDocumentRequirement>(d, 'r.pd').template.sections = []) },
  { rule: 'template-empty', mutate: (d) => void (req<ProducedDocumentRequirement>(d, 'r.pd').template.sections[0]!.sources = []) },  { rule: 'door-sample-setup', mutate: (d) => void (req(d, 'r.q').sampleSetup = true) },
  { rule: 'door-sample-setup', mutate: (d) => void (d.doorProfiles![0]!.sampleSetup = true) },
];
