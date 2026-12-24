import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Definition, Question, View } from '../../definitions/types.ts';
import type { DocumentTemplate, DoorRequirement, RequirementSettings } from '../../definitions/doors.ts';
import { currentAnswersHash } from '../workflow/index.ts';
import { def as baseDef, makeSub, ROUND1 } from '../workflow/fixture.ts';
import type { WorkflowSubmission } from '../workflow/types.ts';
import {
  applicability,
  buildDocumentModel,
  doorSignOffHash,
  gatingReasons,
  mergedEffective,
  requirementStates,
  type DocumentSnapshot,
  type DoorsInput,
  type RequirementProgress,
  type RequirementState,
} from './index.ts';
import { documentSourceHash } from './document.ts';

const dq = (id: string, type: Question['type'], extra: Partial<Question> = {}): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type, groups: [1], required: true, scope: 'door', ...extra });
const view = (id: string, questionIds: string[]): View =>
  ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

const settings = (patch: Partial<RequirementSettings> = {}): RequirementSettings => ({
  responsible: ['ba'],
  openIn: ['domainReview'],
  blocks: { signOff: true, transitionIds: [] },
  appliesWhen: 'always',
  submitterSees: 'status',
  ...patch,
});
const common = (id: string, domain: string, label: string, patch: Partial<RequirementSettings> = {}) =>
  ({ id, domain, label, purpose: 'Because.', status: 'active' as const, settings: settings(patch), contact: null, source: 'test' });

const edw: DoorRequirement = { ...common('security.edw', 'security', 'Security questions'), kind: 'questions', viewId: 'door.edw' };
const hecvat: DoorRequirement = { ...common('security.hecvat', 'security', 'HECVAT'), kind: 'requiredDocument', documentKindId: 'hecvat', minFiles: 1, resultViewId: 'door.hecvatResult', allowRecordedElsewhere: true };
const irq: DoorRequirement = {
  ...common('security.irq', 'security', 'IRQ', { blocks: { signOff: true, transitionIds: ['toGovernance'] } }),
  kind: 'externalForm',
  system: 'ServiceNow',
  formOwner: 'ISO',
  ownerContact: null,
  helpContact: null,
  formUrl: null,
  referenceLabel: 'Request number',
  statusOptions: [
    { id: 'notStarted', label: 'Not started' },
    { id: 'submitted', label: 'Submitted' },
    { id: 'completed', label: 'Completed' },
  ],
  completeStatusIds: ['completed'],
  carryOver: [],
};
const lbc: DoorRequirement = {
  ...common('security.lbc', 'security', 'Business case', { blocks: { signOff: false, transitionIds: ['recordDecision'] } }),
  kind: 'producedDocument',
  template: {
    titlePattern: 'Case for {title}',
    sections: [{ id: 'scope', heading: 'Scope', sources: [{ answer: 'door.scope' }] }],
  },
};
const vendorOnly: DoorRequirement = { ...common('security.vendor', 'security', 'Vendor review', { appliesWhen: { label: 'Vendor', eq: [{ answer: 'fact.a' }, true] } }), kind: 'questions', viewId: 'door.vendor' };
const legalReq: DoorRequirement = { ...common('legal.contract', 'legal', 'Contract'), kind: 'requiredDocument', documentKindId: 'contract', minFiles: 1, allowRecordedElsewhere: false };

const mkDef = (reqs: DoorRequirement[]): Definition => ({
  ...baseDef,
  questions: [
    ...baseDef.questions,
    dq('door.scope', 'longText'),
    dq('door.hecvatOutcome', 'singleChoice', { options: [{ id: 'ok', label: 'Acceptable' }] }),
    dq('door.vendorNote', 'longText'),
  ],
  views: [...baseDef.views, view('door.edw', ['door.scope']), view('door.hecvatResult', ['door.hecvatOutcome']), view('door.vendor', ['door.vendorNote'])],
  doorRequirements: reqs,
  documentKinds: [],
});

const emptyDoors = (patch: Partial<DoorsInput> = {}, answers: DoorsInput['doorAnswers']['answers'] = {}): DoorsInput => ({
  doorAnswers: { answers, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 1 },
  progress: [],
  snapshots: [],
  taggedAttachments: [],
  ...patch,
});
const sub = (patch: Partial<WorkflowSubmission> = {}) => makeSub({ stage: 'domainReview', ...patch });
const stateOf = (d: Definition, s: WorkflowSubmission, doors: DoorsInput, id: string): RequirementState =>
  requirementStates(d, s, doors).find((x) => x.requirementId === id)?.state as RequirementState;
const prog = (patch: Partial<RequirementProgress> & { requirementId: string }): RequirementProgress => ({ domain: 'security', version: 1, ...patch });
const by = { oid: 'u1', name: 'U One' };
const at = '2026-02-01T00:00:00.000Z';

describe('mergedEffective', () => {
  it('merges request and door answers and drops hidden ones', () => {
    const d = mkDef([]);
    d.questions.find((q) => q.id === 'door.vendorNote')!.visibleWhen = { eq: [{ answer: 'door.scope' }, 'show'] };
    const m = mergedEffective(d, sub(), emptyDoors({}, { 'door.scope': 'x', 'door.vendorNote': 'n' }));
    expect(m['basics.title']).toBe('A title');
    expect(m['door.scope']).toBe('x');
    expect(m['door.vendorNote']).toBeUndefined();
  });
});

describe('applicability', () => {
  const d = mkDef([edw, vendorOnly, legalReq, { ...edw, id: 'security.off', status: 'inactive' }]);
  it('inactive, not routed, always, unknown, false', () => {
    expect(applicability(d, sub(), emptyDoors(), d.doorRequirements![3]!)).toBe('inactive');
    expect(applicability(d, sub(), emptyDoors(), edw)).toBe('applies');
    expect(applicability(d, sub(), emptyDoors(), legalReq)).toBe('notApplicable'); // legal not routed (no PHI)
    expect(applicability(d, sub(), emptyDoors(), vendorOnly)).toBe('mayApply'); // fact.a unanswered
    expect(applicability(d, sub({ answers: { ...ROUND1, 'fact.a': true } }), emptyDoors(), vendorOnly)).toBe('applies');
    expect(applicability(d, sub({ answers: { ...ROUND1, 'fact.a': false } }), emptyDoors(), vendorOnly)).toBe('notApplicable');
  });
  it('nothing applies before routing is determined', () => {
    expect(applicability(d, sub({ answers: {} }), emptyDoors(), edw)).toBe('notApplicable');
  });
});

describe('requirementStates: questions', () => {
  const d = mkDef([edw]);
  it('notStarted, inProgress (optional answered but view incomplete), complete', () => {
    expect(stateOf(d, sub(), emptyDoors(), 'security.edw')).toBe('notStarted');
    const d2 = mkDef([{ ...edw, viewId: 'door.two' } as DoorRequirement]);
    d2.questions.push(dq('door.b', 'longText'));
    d2.views.push(view('door.two', ['door.scope', 'door.b']));
    expect(stateOf(d2, sub(), emptyDoors({}, { 'door.scope': 'x' }), 'security.edw')).toBe('inProgress');
    expect(stateOf(d, sub(), emptyDoors({}, { 'door.scope': 'x' }), 'security.edw')).toBe('complete');
  });
  it('touched says whether anything was saved, so a requirement complete only because every question is optional is not touched', () => {
    const optional = mkDef([{ ...edw, viewId: 'door.opt' } as DoorRequirement]);
    optional.questions.push(dq('door.o', 'longText', { required: false }));
    optional.views.push(view('door.opt', ['door.o']));
    const untouched = requirementStates(optional, sub(), emptyDoors())[0]!;
    expect(untouched).toMatchObject({ state: 'complete', touched: false });
    expect(requirementStates(optional, sub(), emptyDoors({}, { 'door.o': 'x' }))[0]).toMatchObject({ state: 'complete', touched: true });
    expect(requirementStates(d, sub(), emptyDoors())[0]!.touched).toBe(false);
    expect(requirementStates(d, sub(), emptyDoors({}, { 'door.scope': 'x' }))[0]!.touched).toBe(true);
  });
  it('notOpenYet names the stage; complete beats it', () => {
    const s = sub({ stage: 'assessment' });
    const st = requirementStates(d, s, emptyDoors())[0]!;
    expect(st.state).toBe('notOpenYet');
    expect(st.reason).toBe('Opens at Stage domainReview');
    expect(stateOf(d, s, emptyDoors({}, { 'door.scope': 'x' }), 'security.edw')).toBe('complete');
  });
  it('waived and mayApply', () => {
    expect(stateOf(d, sub(), emptyDoors({ progress: [prog({ requirementId: 'security.edw', waiver: { reason: 'n/a', by, at } })] }), 'security.edw')).toBe('waived');
    const dv = mkDef([vendorOnly]);
    expect(stateOf(dv, sub(), emptyDoors(), 'security.vendor')).toBe('mayApply');
  });
  it('inactive and notApplicable', () => {
    const dd = mkDef([{ ...edw, status: 'inactive' }, legalReq]);
    expect(stateOf(dd, sub(), emptyDoors(), 'security.edw')).toBe('inactive');
    expect(stateOf(dd, sub(), emptyDoors(), 'legal.contract')).toBe('notApplicable');
  });
});

describe('requirementStates: requiredDocument', () => {
  const d = mkDef([hecvat]);
  const file = (status: DoorsInput['taggedAttachments'][number]['status'], id = 'a1') => ({ id, documentKindId: 'hecvat', status });
  it('needs a counted file and the result view', () => {
    expect(stateOf(d, sub(), emptyDoors(), 'security.hecvat')).toBe('notStarted');
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [file('scanning')] }), 'security.hecvat')).toBe('inProgress');
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [file('infected')] }), 'security.hecvat')).toBe('inProgress');
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [file('clean')] }), 'security.hecvat')).toBe('inProgress'); // result missing
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [file('clean')] }, { 'door.hecvatOutcome': 'ok' }), 'security.hecvat')).toBe('complete');
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [file('notScanned')] }, { 'door.hecvatOutcome': 'ok' }), 'security.hecvat')).toBe('complete');
  });
  it('recordedElsewhere replaces the file; other kinds do not count', () => {
    const rec = prog({ requirementId: 'security.hecvat', recordedElsewhere: { location: 'Box', reason: 'no uploads', by, at } });
    expect(stateOf(d, sub(), emptyDoors({ progress: [rec] }, { 'door.hecvatOutcome': 'ok' }), 'security.hecvat')).toBe('complete');
    const other = { id: 'z', documentKindId: 'contract', status: 'clean' as const };
    expect(stateOf(d, sub(), emptyDoors({ taggedAttachments: [other] }), 'security.hecvat')).toBe('notStarted');
  });
  it('minFiles', () => {
    const d2 = mkDef([{ ...hecvat, minFiles: 2 } as DoorRequirement]);
    const one = emptyDoors({ taggedAttachments: [file('clean')] }, { 'door.hecvatOutcome': 'ok' });
    expect(stateOf(d2, sub(), one, 'security.hecvat')).toBe('inProgress');
    expect(stateOf(d2, sub(), emptyDoors({ taggedAttachments: [file('clean'), file('clean', 'a2')] }, { 'door.hecvatOutcome': 'ok' }), 'security.hecvat')).toBe('complete');
  });
});

describe('requirementStates: externalForm', () => {
  const d = mkDef([irq]);
  const ef = (statusId: string) => prog({ requirementId: 'security.irq', externalForm: { statusId, by, at } });
  it('follows the status', () => {
    expect(stateOf(d, sub(), emptyDoors(), 'security.irq')).toBe('notStarted');
    expect(stateOf(d, sub(), emptyDoors({ progress: [ef('notStarted')] }), 'security.irq')).toBe('notStarted');
    expect(stateOf(d, sub(), emptyDoors({ progress: [ef('submitted')] }), 'security.irq')).toBe('inProgress');
    expect(stateOf(d, sub(), emptyDoors({ progress: [ef('completed')] }), 'security.irq')).toBe('complete');
  });
});

describe('requirementStates: producedDocument', () => {
  const d = mkDef([lbc]);
  const doors = emptyDoors({}, { 'door.scope': 'Scope text' });
  const snap = (hash: string, seq = 1): DocumentSnapshot => ({ requirementId: 'security.lbc', seq, model: { title: 't', sections: [], missingSectionIds: [] }, sourceHash: hash, definitionVersion: 1, issuedBy: by, issuedAt: at });
  const current = documentSourceHash(d, { ...doors.doorAnswers.answers, ...ROUND1 }, { title: 'A title' }, (lbc as Extract<DoorRequirement, { kind: 'producedDocument' }>).template);
  it('notStarted without a snapshot; complete when hashes match; outOfDate when they differ', () => {
    expect(stateOf(d, sub(), doors, 'security.lbc')).toBe('notStarted');
    expect(stateOf(d, sub(), { ...doors, snapshots: [snap(current)] }, 'security.lbc')).toBe('complete');
    const st = requirementStates(d, sub(), { ...doors, snapshots: [snap('old')] })[0]!;
    expect(st.state).toBe('outOfDate');
    expect(st.reason).toBe('Answers changed since version 1 was issued');
  });
  it('uses the highest seq', () => {
    expect(stateOf(d, sub(), { ...doors, snapshots: [snap(current, 2), snap('old', 1)] }, 'security.lbc')).toBe('complete');
  });
  it('a changed source answer makes it outOfDate', () => {
    const changed = emptyDoors({ snapshots: [snap(current)] }, { 'door.scope': 'Different' });
    expect(stateOf(d, sub(), changed, 'security.lbc')).toBe('outOfDate');
  });
  it('reads the committed answers passed in, not staff typing in progress', () => {
    const typed = emptyDoors({ snapshots: [snap(current)] }, { 'door.scope': 'Typing...' });
    const st = requirementStates(d, sub(), typed, { committed: { ...ROUND1, 'door.scope': 'Scope text' } });
    expect(st[0]!.state).toBe('complete');
  });
});

describe('gatingReasons', () => {
  const d = mkDef([edw, hecvat, irq, lbc]);
  it('lists what a sign-off still needs, in words', () => {
    const r = gatingReasons(d, sub(), emptyDoors(), { signOff: 'security' });
    expect(r).toEqual(['Security sign-off needs: Security questions answered; HECVAT attached and its result recorded; IRQ completed']);
  });
  it('clears as items complete or are waived', () => {
    const doors = emptyDoors(
      { taggedAttachments: [{ id: 'a', documentKindId: 'hecvat', status: 'clean' }], progress: [prog({ requirementId: 'security.irq', waiver: { reason: 'r', by, at } })] },
      { 'door.scope': 'x', 'door.hecvatOutcome': 'ok' },
    );
    expect(gatingReasons(d, sub(), doors, { signOff: 'security' })).toEqual([]);
  });
  it('transition gating uses the named transitions only', () => {
    expect(gatingReasons(d, sub(), emptyDoors(), { transitionId: 'toGovernance' })).toEqual(['toGovernance needs: IRQ completed']);
    expect(gatingReasons(d, sub(), emptyDoors(), { transitionId: 'recordDecision' })).toEqual(['recordDecision needs: Business case issued']);
    expect(gatingReasons(d, sub(), emptyDoors(), { transitionId: 'submit' })).toEqual([]);
  });
  it('mayApply gates; notApplicable and inactive do not; informational does not', () => {
    const dv = mkDef([vendorOnly, { ...edw, status: 'inactive' }, legalReq, { ...hecvat, settings: settings({ blocks: { signOff: false, transitionIds: [] } }) }]);
    expect(gatingReasons(dv, sub(), emptyDoors(), { signOff: 'security' })).toEqual(['Security sign-off needs: Vendor review answered']);
    expect(gatingReasons(dv, sub(), emptyDoors(), { signOff: 'legal' })).toEqual([]);
    const dn = mkDef([{ ...vendorOnly, settings: settings({ appliesWhen: { eq: [{ answer: 'fact.a' }, true] }, blocks: null }) }]);
    expect(gatingReasons(dn, sub(), emptyDoors(), { signOff: 'security' })).toEqual([]);
  });
  it('an outdated document asks to be issued again', () => {
    const dl = mkDef([{ ...lbc, settings: settings({ blocks: { signOff: true, transitionIds: [] } }) }]);
    const snap: DocumentSnapshot = { requirementId: 'security.lbc', seq: 1, model: { title: '', sections: [], missingSectionIds: [] }, sourceHash: 'old', definitionVersion: 1, issuedBy: by, issuedAt: at };
    expect(gatingReasons(dl, sub(), emptyDoors({ snapshots: [snap] }), { signOff: 'security' })).toEqual(['Security sign-off needs: Business case issued again']);
  });
});

describe('doorSignOffHash', () => {
  it('equals today\'s hash when the door has no active requirement', () => {
    const none = mkDef([]);
    const s = sub();
    expect(doorSignOffHash(none, s, emptyDoors(), 'security')).toBe(currentAnswersHash(none, s));
    expect(doorSignOffHash(none, s, emptyDoors(), 'security')).toBe(currentAnswersHash(baseDef, s));
    const inactive = mkDef([{ ...edw, status: 'inactive' }]);
    expect(doorSignOffHash(inactive, s, emptyDoors({}, { 'door.scope': 'x' }), 'security')).toBe(currentAnswersHash(inactive, s));
    // A requirement for another door does not touch this one.
    const other = mkDef([legalReq]);
    expect(doorSignOffHash(other, s, emptyDoors(), 'security')).toBe(currentAnswersHash(other, s));
  });
  it('changes only for the door whose door answers change', () => {
    const legalEdw: DoorRequirement = { ...edw, id: 'legal.q', domain: 'legal', viewId: 'door.vendor' };
    const s = sub({ answers: { ...ROUND1, 'basics.involvesPHI': true } });
    const d = mkDef([edw, legalEdw]);
    const a = emptyDoors({}, { 'door.scope': 'one', 'door.vendorNote': 'n' });
    const b = emptyDoors({}, { 'door.scope': 'two', 'door.vendorNote': 'n' });
    expect(doorSignOffHash(d, s, a, 'security')).not.toBe(doorSignOffHash(d, s, b, 'security'));
    expect(doorSignOffHash(d, s, a, 'legal')).toBe(doorSignOffHash(d, s, b, 'legal'));
    expect(doorSignOffHash(d, s, a, 'security')).not.toBe(currentAnswersHash(d, s));
  });
  it('changes with tagged files that count, not with other kinds or infected files', () => {
    const d = mkDef([hecvat]);
    const base = doorSignOffHash(d, sub(), emptyDoors(), 'security');
    const withFile = doorSignOffHash(d, sub(), emptyDoors({ taggedAttachments: [{ id: 'a', documentKindId: 'hecvat', status: 'clean' }] }), 'security');
    expect(withFile).not.toBe(base);
    expect(doorSignOffHash(d, sub(), emptyDoors({ taggedAttachments: [{ id: 'b', documentKindId: 'contract', status: 'clean' }] }), 'security')).toBe(base);
    expect(doorSignOffHash(d, sub(), emptyDoors({ taggedAttachments: [{ id: 'a', documentKindId: 'hecvat', status: 'infected' }] }), 'security')).toBe(base);
  });
  it('a request answer a sign-off covers still changes it', () => {
    const d = mkDef([edw]);
    expect(doorSignOffHash(d, sub(), emptyDoors(), 'security')).not.toBe(doorSignOffHash(d, sub({ answers: { ...ROUND1, 'basics.title': 'Other' } }), emptyDoors(), 'security'));
  });
  it('is stable for equal inputs', () => {
    const d = mkDef([edw, hecvat]);
    expect(doorSignOffHash(d, sub(), emptyDoors({}, { 'door.scope': 'x' }), 'security')).toBe(doorSignOffHash(d, sub(), emptyDoors({}, { 'door.scope': 'x' }), 'security'));
  });
});

describe('buildDocumentModel', () => {
  const tpl: DocumentTemplate = {
    titlePattern: 'Lean Business Case for {title}',
    sections: [
      { id: 'owners', heading: 'Owners', group: 'People', sources: [{ answer: 'door.owners' }] },
      { id: 'cost', heading: 'MVP cost', sources: [{ answer: 'door.cost', showLabel: true }] },
      { id: 'ind', heading: 'Indicators', sources: [{ answer: 'door.ind' }] },
      { id: 'hope', heading: 'Hypothesis', guidance: 'We believe...', sources: [{ answer: 'door.hope' }] },
      { id: 'sys', heading: 'System', sources: [{ system: 'reference' }, { system: 'attachments' }] },
      { id: 'sum', heading: 'Summary', sources: [{ committeeSummary: true as const }] },
      { id: 'gov', heading: 'Go / No-Go', sources: [{ governance: true as const }] },
      { id: 'choice', heading: 'Choice', sources: [{ answer: 'door.choice' }] },
    ],
  };
  const d: Definition = {
    ...baseDef,
    questions: [
      ...baseDef.questions,
      dq('door.owners', 'longText'),
      dq('door.cost', 'moneyRange'),
      dq('door.ind', 'table', { columns: [{ id: 'name', label: 'Indicator', type: 'shortText' }, { id: 'target', label: 'Target', type: 'number' }] }),
      dq('door.hope', 'longText'),
      dq('door.choice', 'singleChoice', { options: [{ id: 'ok', label: 'Acceptable' }] }),
    ],
  };
  const answers = {
    'door.owners': 'Ann\n- Bob\n\n2. Cy',
    'door.cost': { low: 1000, high: 25000.5, currency: 'USD' as const },
    'door.ind': { rows: [{ name: 'Speed', target: 5 }, { name: '', target: '' }] },
    'door.choice': 'ok',
  };
  const extras = { title: 'Widget', reference: 'INN-1', attachmentNames: ['a.pdf', 'b.pdf'], committeeSummary: 'Fine.', governance: { decision: 'Approved', date: '2026-03-01' } };
  const m = buildDocumentModel(d, answers, extras, tpl);
  const sec = (id: string) => m.sections.find((s) => s.id === id)!;

  it('title, group, and a long text with line breaks becomes a list', () => {
    expect(m.title).toBe('Lean Business Case for Widget');
    expect(sec('owners').group).toBe('People');
    expect(sec('owners').blocks).toEqual([{ kind: 'list', items: ['Ann', 'Bob', 'Cy'] }]);
  });
  it('money range is "$a – $b" and a label shows when asked', () => {
    expect(sec('cost').blocks).toEqual([{ kind: 'text', label: 'Door door.cost', text: '$1,000 – $25,000.50' }]);
  });
  it('table answer becomes a table block without blank rows', () => {
    expect(sec('ind').blocks).toEqual([{ kind: 'table', columns: ['Indicator', 'Target'], rows: [['Speed', '5']] }]);
  });
  it('choices show labels; system, summary and governance sources', () => {
    expect(sec('choice').blocks).toEqual([{ kind: 'text', text: 'Acceptable' }]);
    expect(sec('sys').blocks).toEqual([{ kind: 'text', text: 'INN-1' }, { kind: 'list', items: ['a.pdf', 'b.pdf'] }]);
    expect(sec('sum').blocks).toEqual([{ kind: 'text', text: 'Fine.' }]);
    expect(sec('gov').blocks).toEqual([{ kind: 'text', label: 'Decision', text: 'Approved' }, { kind: 'text', label: 'Date', text: '2026-03-01' }]);
  });
  it('empty sections are flagged, keep guidance, and are listed', () => {
    expect(sec('hope')).toMatchObject({ empty: true, blocks: [], guidance: 'We believe...' });
    expect(m.missingSectionIds).toEqual(['hope']);
    expect(sec('owners').empty).toBe(false);
  });
  it('drops hidden answers and is deterministic', () => {
    const d2: Definition = { ...d, questions: d.questions.map((q) => (q.id === 'door.owners' ? { ...q, visibleWhen: { eq: [{ answer: 'door.choice' }, 'nope'] } } : q)) };
    expect(buildDocumentModel(d2, answers, extras, tpl).missingSectionIds).toContain('owners');
    expect(buildDocumentModel(d, answers, extras, tpl)).toEqual(m);
  });
  it('a missing reference leaves no hole in the title', () => {
    expect(buildDocumentModel(d, {}, { title: 'W' }, { titlePattern: '{reference} Case for {title}', sections: [] }).title).toBe('Case for W');
  });
});

describe('requirementStates is total', () => {
  const reqs = [edw, hecvat, irq, lbc, vendorOnly, legalReq, { ...edw, id: 'x.inactive', status: 'inactive' as const }, { ...hecvat, id: 'x.nullset', settings: { ...settings(), openIn: null, blocks: null, appliesWhen: null } }] as DoorRequirement[];
  const d = mkDef(reqs);
  const stages = baseDef.workflow.stages.map((s) => s.id);
  const stateNames: RequirementState[] = ['inactive', 'notApplicable', 'mayApply', 'notOpenYet', 'notStarted', 'inProgress', 'complete', 'outOfDate', 'waived'];
  const val = fc.oneof(fc.string(), fc.boolean(), fc.double(), fc.constant(undefined), fc.constant({ rows: [] }), fc.constant({ low: 1, high: 2, currency: 'USD' as const }));
  const answerMap = fc.dictionary(fc.constantFrom('door.scope', 'door.hecvatOutcome', 'door.vendorNote', 'fact.a', 'basics.usesAI', 'basics.involvesPHI', 'junk'), val);
  it('always returns one defined state per requirement and never throws', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...stages),
        answerMap,
        answerMap,
        fc.array(fc.record({ id: fc.string(), documentKindId: fc.constantFrom('hecvat', 'contract', 'zzz'), status: fc.constantFrom('uploading', 'scanning', 'clean', 'infected', 'notScanned') }), { maxLength: 3 }),
        fc.array(fc.constantFrom('security.irq', 'security.edw', 'nope'), { maxLength: 3 }),
        fc.array(fc.integer({ min: -1, max: 3 }), { maxLength: 2 }),
        (stage, reqAnswers, doorAnswers, files, waived, seqs) => {
          const s = makeSub({ stage, answers: reqAnswers as never });
          const doors = emptyDoors(
            {
              taggedAttachments: files,
              progress: waived.map((id) => prog({ requirementId: id, waiver: { reason: 'r', by, at }, externalForm: { statusId: 'bogus', by, at } })),
              snapshots: seqs.map((seq) => ({ requirementId: 'security.lbc', seq, model: { title: '', sections: [], missingSectionIds: [] }, sourceHash: 'h', definitionVersion: 1, issuedBy: by, issuedAt: at })),
            },
            doorAnswers as never,
          );
          const out = requirementStates(d, s, doors);
          expect(out).toHaveLength(reqs.length);
          for (const o of out) expect(stateNames).toContain(o.state);
          doorSignOffHash(d, s, doors, 'security');
          gatingReasons(d, s, doors, { signOff: 'security' });
          gatingReasons(d, s, doors, { transitionId: 'toGovernance' });
        },
      ),
      { numRuns: 200 },
    );
  });
});
