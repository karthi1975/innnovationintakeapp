import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lintDefinition } from '../../lint/lint.ts';
import { applyEdit } from '../edits.ts';
import type { DocumentKind, DoorProfile, DoorRequirement } from '../doors.ts';
import { INNOVATION_DEFINITION } from '../seed/index.ts';
import type { Definition, Question } from '../types.ts';
import { DOCUMENT_KINDS } from './documents.ts';
import { EDW_CONTEXT_QUESTION_IDS, EDW_REQUIREMENT_ID, EDW_VIEW_ID } from './edw.ts';
import { applyLibraryItem, getLibraryItem, LIBRARY_ITEMS, libraryClosure, libraryEditsFor } from './index.ts';
import { IRQ_REQUIREMENT_ID } from './irq.ts';
import { IRQ_QUESTIONS_REQUIREMENT_ID, IRQ_QUESTIONS_VIEW_ID } from './irqQuestions.ts';
import { LBC_DOCUMENT_REQUIREMENT_ID, LBC_VIEW_ID } from './lbc.ts';

const innovation = (): Definition => structuredClone(INNOVATION_DEFINITION);
const applied = (id: string): Definition => {
  const r = applyLibraryItem(innovation(), id);
  if (!r.ok) throw new Error(r.message);
  return r.definition;
};
const everything = (): Definition => {
  let def = innovation();
  for (const item of LIBRARY_ITEMS) {
    for (const edit of item.edits) {
      const r = applyEdit(def, edit);
      if (!r.ok) throw new Error(`${item.id}: ${r.message}`);
      def = r.definition;
    }
  }
  return def;
};
const question = (def: Definition, id: string): Question => {
  const q = def.questions.find((x) => x.id === id);
  if (!q) throw new Error(`no question ${id}`);
  return q;
};
const requirement = (def: Definition, id: string): DoorRequirement => {
  const r = def.doorRequirements?.find((x) => x.id === id);
  if (!r) throw new Error(`no requirement ${id}`);
  return r;
};

describe('library structure', () => {
  it('has unique item ids, and every required item exists', () => {
    const ids = LIBRARY_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of LIBRARY_ITEMS) for (const r of item.requires) expect(ids).toContain(r);
  });

  it('puts required items first and each item once', () => {
    expect(libraryClosure('lbc-document')?.map((i) => i.id)).toEqual(['door-shared', 'lbc-fields', 'lbc-document']);
    expect(libraryClosure('nope')).toBeNull();
    expect(libraryEditsFor('nope')).toBeNull();
    expect(applyLibraryItem(innovation(), 'nope')).toMatchObject({ ok: false });
  });

  it('is not part of published version 1', () => {
    expect(INNOVATION_DEFINITION.doorRequirements).toBeUndefined();
    expect(INNOVATION_DEFINITION.questions.some((q) => q.scope === 'door')).toBe(false);
  });
});

describe('every item, applied to Innovation version 1', () => {
  it.each(LIBRARY_ITEMS.map((i) => i.id))('%s lints with no errors (with what it requires)', (id) => {
    const result = lintDefinition(applied(id));
    expect(result.errors).toEqual([]);
  });

  it('lints with no errors when every item is applied together', () => {
    expect(lintDefinition(everything()).errors).toEqual([]);
  });

  it('leaves version 1 itself with no errors', () => {
    expect(lintDefinition(innovation()).errors).toEqual([]);
  });

  it('refuses a second import of the same item (nothing is silently doubled)', () => {
    const once = applied('edw-intake');
    const again = applyLibraryItem(once, 'edw-intake');
    expect(again).toMatchObject({ ok: false });
  });

  it('does not change the definition it was given', () => {
    const def = innovation();
    const before = JSON.stringify(def);
    applyLibraryItem(def, 'security.irq');
    expect(JSON.stringify(def)).toBe(before);
  });
});

describe('no assumptions: everything is undecided', () => {
  const def = everything();
  const reqs = def.doorRequirements ?? [];

  it('has requirements of all four kinds', () => {
    expect([...new Set(reqs.map((r) => r.kind))].sort()).toEqual(['externalForm', 'producedDocument', 'questions', 'requiredDocument']);
    expect(reqs.map((r) => r.id).sort()).toEqual(
      ['applications.hecvat', 'applications.lbcDocument', 'applications.lbcFields', 'architecture.quote', 'compliance.hecvat', 'data.edwIntake', 'legal.contract', 'security.hecvat', 'security.irq', 'security.irqQuestions'].sort(),
    );
  });

  it.each(reqs.map((r) => [r.id, r] as const))('%s is inactive with every setting and its contact null', (_id, r) => {
    expect(r.status).toBe('inactive');
    expect(r.settings).toEqual({ responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null });
    expect(r.contact).toBeNull();
    expect(r.purpose.length).toBeGreaterThan(0);
    expect(r.purpose.length).toBeLessThanOrEqual(400);
    if (r.kind === 'requiredDocument') expect(r.allowRecordedElsewhere).toBeNull();
    if (r.kind === 'externalForm') {
      expect(r.ownerContact).toBeNull();
      expect(r.helpContact).toBeNull();
      expect(r.formUrl).toBeNull();
    }
  });

  it('gives every document kind a null contact and no blank-copy link', () => {
    const kinds: DocumentKind[] = def.documentKinds ?? [];
    expect(kinds.map((k) => k.id)).toEqual(['hecvat', 'contract', 'quote']);
    for (const k of kinds) {
      expect(k.contact).toBeNull();
      expect(k.templateUrl).toBeNull();
    }
  });

  it('gives every door profile an empty contact list', () => {
    const profiles: DoorProfile[] = def.doorProfiles ?? [];
    expect(profiles.length).toBeGreaterThan(0);
    for (const p of profiles) expect(p.contacts).toEqual([]);
    for (const p of profiles) expect(def.domains.some((d) => d.id === p.domain)).toBe(true);
  });

  it('keeps every library question a door question, in no request view', () => {
    const libraryIds = new Set(def.questions.filter((q) => q.scope === 'door').map((q) => q.id));
    expect(libraryIds.size).toBeGreaterThan(20);
    for (const v of def.views) {
      if (INNOVATION_DEFINITION.views.some((x) => x.id === v.id)) for (const id of v.questionIds) expect(libraryIds.has(id)).toBe(false);
    }
    // door questions come after every request question (ARCH §4.1, lint door-question-order)
    const firstDoor = def.questions.findIndex((q) => q.scope === 'door');
    expect(def.questions.slice(firstDoor).every((q) => q.scope === 'door')).toBe(true);
  });
});

describe('no personal details in the repo', () => {
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
  const UNID = /\bu\d{7}\b/i;
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = `${dir}/${name}`;
      if (statSync(path).isDirectory()) return sources(path);
      return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
    });
  const roots = ['../seed', '.'].map((p) => fileURLToPath(new URL(p, import.meta.url)).replace(/\/$/, ''));
  const files = roots.flatMap(sources);

  it('scans the seed and library files', () => {
    expect(files.length).toBeGreaterThan(15);
    expect(files.some((f) => f.endsWith('/seed/innovation.ts'))).toBe(true);
    expect(files.some((f) => f.endsWith('/library/irq.ts'))).toBe(true);
  });

  it('finds no email-shaped string or uNID in any seed or library file', () => {
    const hits = files.flatMap((f) => {
      const text = readFileSync(f, 'utf8');
      return [EMAIL.exec(text)?.[0], UNID.exec(text)?.[0]].filter((x): x is string => x !== undefined).map((x) => `${f}: ${x}`);
    });
    expect(hits).toEqual([]);
  });

  it('would catch one (the pattern itself)', () => {
    expect(EMAIL.test('write to someone@example.org')).toBe(true);
    expect(EMAIL.test('no address here, only @types and a.b')).toBe(false);
    expect(UNID.test('u1234567')).toBe(true);
  });

  it('finds none in the built definitions either', () => {
    expect(EMAIL.test(JSON.stringify(everything()))).toBe(false);
  });
});

describe('edw-intake', () => {
  const def = applied('edw-intake');
  const view = def.views.find((v) => v.id === EDW_VIEW_ID)!;

  // The 18 questions of EDW Intake.pdf, in order, each as the id that holds it (asked) or the earlier answer shown (context).
  const PDF: { text: string; id: string; context?: true }[] = [
    { text: 'What business need or problem are you trying to solve?', id: 'strat.problem', context: true },
    { text: 'What is the scope of the project?', id: 'door.inScope' },
    { text: 'How many users, departments, or business areas will this solution support?', id: 'door.usersSupported' },
    { text: 'Is the customer internal or external to UHealth?', id: 'door.customerLocation' },
    { text: 'Do you need data?', id: 'door.needsData' },
    { text: 'Do you need UHealth data?', id: 'door.needsUHealthData' },
    { text: 'What is the source of the data', id: 'door.dataSources' },
    { text: 'How long will you need access to the data?', id: 'door.accessDuration' },
    { text: 'Will you need access to historical data?', id: 'door.historicalData' },
    { text: 'What are you looking to accomplish with the data?', id: 'door.dataPurpose' },
    { text: 'Does the solution need to be delivered within Epic?', id: 'door.deliverInEpic' },
    { text: 'Do you require a real-time data solution (e.g., FHIR)?', id: 'door.realTime' },
    { text: 'Is there an AI or machine learning component?', id: 'fact.usesAI', context: true },
    { text: 'Is this request related to research or an upcoming grant?', id: 'door.researchOrGrant' },
    { text: 'Do you have an approved IRB?', id: 'door.irbApproved' },
    { text: 'Will data be shared with a third party?', id: 'door.thirdPartySharing' },
    { text: 'Where will the data be stored, accessed, or processed?', id: 'door.dataLocation' },
    { text: 'Are you retiring an existing system and need to retain data', id: 'door.retainForRetirement' },
  ];

  it('covers all 18 PDF questions: 16 asked and 2 shown as earlier answers', () => {
    expect(PDF).toHaveLength(18);
    const asked = PDF.filter((p) => !p.context);
    expect(asked).toHaveLength(16);
    for (const p of asked) {
      expect(view.questionIds, p.id).toContain(p.id);
      expect(question(def, p.id).label, p.id).toContain(p.text);
    }
    for (const p of PDF.filter((x) => x.context)) {
      expect(view.contextQuestionIds, p.id).toContain(p.id);
      expect(view.questionIds).not.toContain(p.id);
    }
    expect(view.questionIds).toEqual(asked.map((p) => p.id));
  });

  it('names the infrastructure answer as context for where the data is stored', () => {
    expect(view.contextQuestionIds).toEqual(EDW_CONTEXT_QUESTION_IDS);
    expect(EDW_CONTEXT_QUESTION_IDS).toEqual(['strat.problem', 'fact.usesAI', 'tech.infrastructure']);
  });

  it('has every context id in the seed, and asks none of them again', () => {
    for (const id of EDW_CONTEXT_QUESTION_IDS) expect(INNOVATION_DEFINITION.questions.some((q) => q.id === id)).toBe(true);
    for (const q of def.questions.filter((x) => x.scope === 'door')) expect(EDW_CONTEXT_QUESTION_IDS).not.toContain(q.id);
  });

  it('uses the proposed types, options and show/hide rules of ARCH §4.1', () => {
    const type = (id: string) => question(def, id).type;
    expect(type('door.inScope')).toBe('longText');
    expect(type('door.usersSupported')).toBe('longText');
    expect(question(def, 'door.customerLocation').options?.map((o) => o.label)).toEqual(['Internal', 'External', 'Both']);
    for (const id of ['door.needsData', 'door.needsUHealthData', 'door.historicalData', 'door.deliverInEpic', 'door.realTime', 'door.researchOrGrant', 'door.irbApproved', 'door.thirdPartySharing', 'door.retainForRetirement']) {
      expect(type(id), id).toBe('yesNo');
    }
    expect(type('door.dataSources')).toBe('multiChoice');
    expect(question(def, 'door.dataSources').options?.map((o) => o.label)).toEqual(['Epic', 'PACS', 'External vendor', 'Other']);
    expect(question(def, 'door.dataSources').options?.find((o) => o.id === 'other')?.allowsOtherText).toBe(true);
    expect(type('door.accessDuration')).toBe('shortText');
    expect(question(def, 'door.dataPurpose').options?.map((o) => o.label)).toEqual(['Ongoing report or dashboard', 'One-time request', 'Analytics or predictive analytics', 'Custom application']);
    expect(type('door.dataPurpose')).toBe('multiChoice');
    expect(type('door.dataLocation')).toBe('longText');
    const shownWhen = (id: string) => (question(def, id).visibleWhen as { isTrue?: { answer: string } } | undefined)?.isTrue?.answer;
    for (const id of ['door.needsUHealthData', 'door.dataSources', 'door.accessDuration', 'door.historicalData']) expect(shownWhen(id), id).toBe('door.needsData');
    expect(shownWhen('door.irbApproved')).toBe('door.researchOrGrant');
    for (const id of ['door.needsData', 'door.customerLocation', 'door.dataPurpose', 'door.deliverInEpic', 'door.realTime', 'door.researchOrGrant', 'door.thirdPartySharing', 'door.dataLocation', 'door.retainForRetirement']) {
      expect(question(def, id).visibleWhen, id).toBeUndefined();
    }
  });

  it('holds one inactive questions requirement for the Data door', () => {
    expect(requirement(def, EDW_REQUIREMENT_ID)).toMatchObject({ kind: 'questions', domain: 'data', status: 'inactive', viewId: EDW_VIEW_ID });
  });
});

describe('lbc-fields (ARCH §4.1)', () => {
  const def = applied('lbc-fields');
  const view = def.views.find((v) => v.id === LBC_VIEW_ID)!;

  it('adds the questions the template needs, with the stated types', () => {
    const expected: Record<string, string> = {
      'lbc.owners': 'longText',
      'lbc.stakeholders': 'longText',
      'lbc.hypothesis': 'longText',
      'lbc.outcomeHypothesis': 'longText',
      'lbc.leadingIndicators': 'table',
      'door.inScope': 'longText',
      'door.outOfScope': 'longText',
      'lbc.mvpFeatures': 'longText',
      'lbc.additionalFeatures': 'longText',
      'lbc.mvpCost': 'moneyRange',
      'lbc.sequencing': 'longText',
      'lbc.notes': 'longText',
    };
    for (const [id, type] of Object.entries(expected)) {
      expect(question(def, id).type, id).toBe(type);
      expect(question(def, id).scope, id).toBe('door');
    }
    expect([...view.questionIds].sort()).toEqual(Object.keys(expected).sort());
  });

  it('keeps the names of people out of AI, and the notes optional', () => {
    expect(question(def, 'lbc.owners').aiExcluded).toBe(true);
    expect(question(def, 'lbc.stakeholders').aiExcluded).toBe(true);
    for (const q of def.questions.filter((x) => x.scope === 'door' && x.id !== 'lbc.owners' && x.id !== 'lbc.stakeholders')) expect(q.aiExcluded).toBeUndefined();
    for (const q of def.questions.filter((x) => x.scope === 'door')) expect(q.required).toBeUndefined();
  });

  it('defines the leading-indicators table with four columns and at most 6 rows', () => {
    const q = question(def, 'lbc.leadingIndicators');
    expect(q.columns?.map((c) => c.label)).toEqual(['Indicator', 'Description', 'Why it predicts the outcome', 'Measurement target']);
    expect(q.constraints?.maxRows).toBe(6);
  });

  it('shows earlier answers as context and does not ask them again', () => {
    expect(view.contextQuestionIds).toEqual(['basics.description', 'strat.problem', 'basics.beneficiaries', 'fin.capex', 'fin.opex', 'fin.savings', 'fin.revenue', 'fin.roi', 'fin.alternatives', 'ops.reliability', 'tech.scalability']);
    for (const id of view.contextQuestionIds ?? []) expect(INNOVATION_DEFINITION.questions.some((q) => q.id === id), id).toBe(true);
    expect(view.questionIds).not.toContain('fin.capex');
  });

  it('shares the scope question with the EDW item, which holds it once', () => {
    const both = everything();
    expect(both.questions.filter((q) => q.id === 'door.inScope')).toHaveLength(1);
    expect(both.views.find((v) => v.id === EDW_VIEW_ID)?.questionIds).toContain('door.inScope');
    expect(both.views.find((v) => v.id === LBC_VIEW_ID)?.questionIds).toContain('door.inScope');
  });
});

describe('lbc-document (ARCH §4.2)', () => {
  const def = applied('lbc-document');
  const req = requirement(def, LBC_DOCUMENT_REQUIREMENT_ID);

  it('is a produced document for the Portfolio door', () => {
    expect(req).toMatchObject({ kind: 'producedDocument', domain: 'applications', status: 'inactive' });
    if (req.kind !== 'producedDocument') throw new Error('kind');
    expect(req.template.titlePattern).toBe('Lean Business Case for {title}');
  });

  it('maps each section to the sources of the ARCH table, in order', () => {
    if (req.kind !== 'producedDocument') throw new Error('kind');
    const rows = req.template.sections.map((s) => [s.heading, s.sources.map((x) => ('answer' in x ? x.answer : 'system' in x ? `system:${x.system}` : 'committeeSummary' in x ? 'committeeSummary' : 'governance'))]);
    expect(rows).toEqual([
      ['Funnel entry date', ['system:submittedAt']],
      ['Project owners', ['lbc.owners']],
      ['Key stakeholders', ['lbc.stakeholders']],
      ['Project description', ['lbc.hypothesis']],
      ['Business outcome hypothesis', ['lbc.outcomeHypothesis']],
      ['Leading indicators', ['lbc.leadingIndicators']],
      ['In scope', ['door.inScope']],
      ['Out of scope', ['door.outOfScope']],
      ['Nonfunctional requirements', ['ops.reliability', 'tech.scalability']],
      ['MVP features', ['lbc.mvpFeatures']],
      ['Additional potential features', ['lbc.additionalFeatures']],
      ['Analysis summary', ['committeeSummary']],
      ['Go / No-Go', ['governance']],
      ['Customers affected', ['basics.beneficiaries']],
      ['Impact on solutions, programs and services', ['tech.integrations', 'tech.archAlignment', 'strat.areas']],
      ['Impact on operations', ['ops.support', 'ops.maintenance', 'ops.ownership']],
      ['MVP cost', ['lbc.mvpCost']],
      ['Estimated implementation cost', ['fin.capex', 'fin.opex']],
      ['Forecasted returns', ['fin.savings', 'fin.revenue', 'fin.roi']],
      ['In-house or outsourced', ['fin.alternatives']],
      ['Sequencing and dependencies', ['lbc.sequencing']],
      ['Attachments', ['system:attachments']],
      ['Other notes', ['lbc.notes']],
    ]);
  });

  it('refers only to questions that exist, and every section has a source and a unique id', () => {
    if (req.kind !== 'producedDocument') throw new Error('kind');
    const ids = new Set(def.questions.map((q) => q.id));
    const sectionIds = req.template.sections.map((s) => s.id);
    expect(new Set(sectionIds).size).toBe(sectionIds.length);
    for (const s of req.template.sections) {
      expect(s.sources.length, s.id).toBeGreaterThan(0);
      for (const src of s.sources) if ('answer' in src) expect(ids.has(src.answer), `${s.id}: ${src.answer}`).toBe(true);
    }
  });
});

describe('required documents (ARCH §4.3)', () => {
  const def = applied('required-documents');

  it('defines the three kinds with their types and readers', () => {
    const kinds = Object.fromEntries(DOCUMENT_KINDS.map((k) => [k.id, [k.acceptedExtensions, k.extractor]]));
    expect(kinds).toEqual({ hecvat: [['xlsx'], 'hecvat4'], contract: [['pdf', 'docx'], 'generic'], quote: [['pdf', 'docx', 'xlsx'], 'generic'] });
  });

  it('points three doors at the one HECVAT kind, with the result view', () => {
    for (const id of ['security.hecvat', 'compliance.hecvat', 'applications.hecvat']) {
      expect(requirement(def, id)).toMatchObject({ kind: 'requiredDocument', documentKindId: 'hecvat', minFiles: 1, resultViewId: 'doorHecvatResult', status: 'inactive' });
    }
    expect(requirement(def, 'security.hecvat').domain).toBe('security');
    expect(requirement(def, 'compliance.hecvat').domain).toBe('compliance');
    expect(requirement(def, 'applications.hecvat').domain).toBe('applications');
  });

  it('adds a contract for Legal and a quote for Architecture', () => {
    expect(requirement(def, 'legal.contract')).toMatchObject({ kind: 'requiredDocument', domain: 'legal', documentKindId: 'contract' });
    expect(requirement(def, 'architecture.quote')).toMatchObject({ kind: 'requiredDocument', domain: 'architecture', documentKindId: 'quote' });
  });

  it('records the HECVAT outcome with the proposed options and notes', () => {
    expect(question(def, 'door.hecvatOutcome').options?.map((o) => o.label)).toEqual(['Acceptable', 'Acceptable with conditions', 'Not acceptable']);
    expect(question(def, 'door.hecvatNotes').type).toBe('longText');
    expect(def.views.find((v) => v.id === 'doorHecvatResult')?.questionIds).toEqual(['door.hecvatOutcome', 'door.hecvatNotes']);
  });
});

describe('security.irq (ARCH §4.4)', () => {
  const def = applied('security.irq');
  const irq = requirement(def, IRQ_REQUIREMENT_ID);

  it('tracks a ServiceNow form owned by the Information Security Office', () => {
    expect(irq).toMatchObject({
      kind: 'externalForm',
      domain: 'security',
      system: 'ServiceNow (IT Portal)',
      formOwner: 'Information Security Office',
      referenceLabel: 'Request number',
      completeStatusIds: ['completed'],
      formUrl: null,
      ownerContact: null,
      helpContact: null,
    });
    if (irq.kind !== 'externalForm') throw new Error('kind');
    expect(irq.statusOptions.map((o) => o.label)).toEqual(['Not started', 'Submitted', 'In review', 'Completed']);
    expect(irq.statusOptions.map((o) => o.id)).toContain('completed');
  });

  it('carries over the rows of the ARCH table', () => {
    if (irq.kind !== 'externalForm') throw new Error('kind');
    expect(irq.carryOver.map((r) => [r.externalLabel, r.from])).toEqual([
      ['Information system', ['basics.title']],
      ['Information system description', ['basics.description']],
      ['Do you have a signed contract with the vendor?', ['fact.hasAgreement']],
      ['Does this information system interface with other systems?', ['fact.hasIntegration', 'tech.integrations']],
      ['Approximate number of users', ['door.usersSupported']],
      ['Types of users', ['basics.beneficiaries']],
      ['Restricted data: PHI', ['sec.phi']],
      ['Is this a cloud service?', ['tech.infrastructure']],
      ['Who maintains the information system?', ['ops.ownership']],
      ['Regulatory compliance', ['sec.regulatory']],
      ['Recovery time / recovery point', ['ops.dr']],
    ]);
  });

  it('shows only answers that exist in the definition', () => {
    if (irq.kind !== 'externalForm') throw new Error('kind');
    const ids = new Set(def.questions.map((q) => q.id));
    for (const row of irq.carryOver) for (const id of row.from) expect(ids.has(id), `${row.externalLabel}: ${id}`).toBe(true);
  });

  it('does not ask the IRQ in the app (no IRQ question set)', () => {
    expect(def.questions.some((q) => q.id.startsWith('irq.'))).toBe(false);
    expect(getLibraryItem('security.irq')?.edits).toHaveLength(1);
  });
});

describe('security-irq-questions (ARCH-domain-request-types §3.2)', () => {
  const def = applied('security-irq-questions');
  const irqQs = def.questions.filter((q) => q.id.startsWith('irq.'));
  const byId = (id: string) => question(def, id);
  const labels = (id: string) => (byId(id).options ?? []).map((o) => o.label);
  const required = (id: string) => byId(id).required === true;

  it('is registered, requires the shared door questions, and lints with no errors', () => {
    expect(getLibraryItem('security-irq-questions')?.requires).toEqual(['door-shared']);
    expect(lintDefinition(def).errors).toEqual([]);
  });

  it('adds 51 door questions with unique ids and unique option ids', () => {
    expect(irqQs).toHaveLength(51);
    expect(new Set(irqQs.map((q) => q.id)).size).toBe(51);
    for (const q of irqQs) {
      expect(q.scope).toBe('door');
      const ids = (q.options ?? []).map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('lists the ids in form order, in one door view', () => {
    const view = def.views.find((v) => v.id === IRQ_QUESTIONS_VIEW_ID);
    expect(view?.questionIds).toEqual(irqQs.map((q) => q.id));
    expect(irqQs.map((q) => q.id).slice(0, 6)).toEqual(['irq.departmentHead', 'irq.itSupport', 'irq.entities', 'irq.importance', 'irq.recoveryTime', 'irq.recoveryPoint']);
    expect(irqQs.at(-1)?.id).toBe('irq.backupsInPlace');
    expect(def.views.filter((v) => v.questionIds.some((id) => id.startsWith('irq.')))).toHaveLength(1);
  });

  it('marks the two questions about people aiExcluded, and only those', () => {
    expect(irqQs.filter((q) => q.aiExcluded).map((q) => q.id)).toEqual(['irq.departmentHead', 'irq.itSupport']);
    expect(byId('irq.departmentHead').type).toBe('person');
    expect(byId('irq.itSupport').type).toBe('person');
  });

  it('requires every question except the department head', () => {
    expect(irqQs.filter((q) => q.required !== true).map((q) => q.id)).toEqual(['irq.departmentHead']);
  });

  it('uses the types of the table', () => {
    const types = (t: string) => irqQs.filter((q) => q.type === t).length;
    expect(types('person')).toBe(2);
    expect(types('multiChoice')).toBe(4);
    expect(types('singleChoice')).toBe(10);
    expect(types('yesNo')).toBe(35);
    expect(types('shortText') + types('longText')).toBe(0);
    for (const id of ['irq.entities', 'irq.dataEntry', 'irq.userTypes', 'irq.operatingSystems']) expect(byId(id).type).toBe('multiChoice');
  });

  it('gives the options in form order', () => {
    expect(labels('irq.entities')).toEqual(['Campus', 'Hospitals and Clinics', 'Health Sciences']);
    expect(labels('irq.importance')).toEqual(['Not important', 'Somewhat important', 'Important', 'Very important', 'Critically important']);
    expect(labels('irq.recoveryTime')).toEqual(['1 - Shortest Recovery Time', '2', '3', '4', '5 - Longest Recovery Time']);
    expect(labels('irq.recoveryPoint')).toEqual(['1 - Shortest Recovery Point', '2', '3', '4', '5 - Longest Recovery Point']);
    expect(labels('irq.administrators')).toEqual(['0 - 4', '5 - 10', '11+']);
    expect(labels('irq.dataEntry')).toEqual(['API', 'Manual entry', 'Other']);
    expect(labels('irq.userCount')).toEqual(['1 - 25', '26 - 100', '101 - 5,000', '5,001 - 10,000', '10,001+']);
    expect(labels('irq.userTypes')).toEqual([
      'Business Associates/Other Affiliates',
      'Contractors/Temporary/Non-Employee Users',
      'Employees/Faculty/Staff',
      'Patients',
      'Students',
      'Vendor/Technical Support',
    ]);
    expect(labels('irq.architecture')).toEqual([
      'Single-Workstation Install',
      'Intranet-Only Client/Server',
      'Intranet-Only Web',
      'Internet-Facing Client/Server',
      'Internet-Facing Web Application',
    ]);
    expect(labels('irq.recordCount')).toEqual(['0 - 499', '500 - 10,000', '10,001 - 100,000', '100,001+']);
    const who = ['IT Support Contact (see IT Support Information at top)', 'UIT/ITS', 'Vendor', 'Other'];
    expect(labels('irq.maintainedBy')).toEqual(who);
    expect(labels('irq.configuredBy')).toEqual(who);
    expect(labels('irq.operatingSystems')).toEqual([
      'Linux',
      'macOS 13 or newer',
      'macOS 12 or older',
      'Windows 11',
      'Windows 10',
      'Windows 8.1, 7, XP or older',
      'Windows Server 2022 or newer',
      'Windows Server 20H2 or older',
      'Other',
    ]);
    expect(labels('irq.systemKind')).toEqual(['Software as a service (SaaS)', 'Other', 'On-premise system', 'Medical device']);
  });

  it('asks the yes/no groups in the order of the form', () => {
    const ids = irqQs.map((q) => q.id);
    const from = (first: string, n: number) => ids.slice(ids.indexOf(first), ids.indexOf(first) + n);
    expect(from('irq.restrictedPii', 6)).toEqual(['irq.restrictedPii', 'irq.restrictedPhi', 'irq.restrictedPci', 'irq.restrictedFinancial', 'irq.restrictedDonor', 'irq.restrictedAuthentication']);
    expect(from('irq.sensitiveIp', 7)).toEqual(['irq.sensitiveIp', 'irq.sensitiveDnpaai', 'irq.sensitiveEmployee', 'irq.sensitiveStudent', 'irq.sensitiveLitigation', 'irq.sensitiveContracts', 'irq.sensitiveBuilding']);
    expect(from('irq.encryptAtRest', 4)).toEqual(['irq.encryptAtRest', 'irq.transmitOutside', 'irq.cloudService', 'irq.sensitiveInNonProd']);
    expect(from('irq.regContractual', 8)).toEqual(['irq.regContractual', 'irq.regCui', 'irq.regFedramp', 'irq.regFerpa', 'irq.regFisma', 'irq.regHipaa', 'irq.regPciDss', 'irq.regOther']);
    expect(from('irq.maintainedBy', 5)).toEqual(['irq.maintainedBy', 'irq.configuredBy', 'irq.operatingSystems', 'irq.systemKind', 'irq.outsourcedDevelopment']);
    expect(from('irq.usesSso', 5)).toEqual(['irq.usesSso', 'irq.createsLogs', 'irq.environmentsSeparated', 'irq.backupsPerRequirements', 'irq.backupsInPlace']);
    expect(required('irq.regOther')).toBe(true);
  });

  it('puts every question in a section of the form, with the form lead-ins as intros', () => {
    const sectionOf = (id: string) => def.sections.find((s) => s.id === byId(id).sectionId);
    expect(sectionOf('irq.departmentHead')?.title).toBe('Department head information');
    expect(sectionOf('irq.itSupport')?.title).toBe('IT support information');
    expect(sectionOf('irq.entities')?.title).toBe('Information system questions');
    expect(sectionOf('irq.userCount')?.title).toBe('Basic system information');
    expect(sectionOf('irq.restrictedPhi')?.intro).toMatch(/restricted data/i);
    expect(sectionOf('irq.sensitiveIp')?.intro).toMatch(/sensitive data/i);
    expect(sectionOf('irq.regHipaa')?.intro).toBe('Is the information system subject to any of the following?');
    expect(sectionOf('irq.encryptAtRest')?.title).toBe('Data classification and encryption');
    expect(sectionOf('irq.maintainedBy')?.title).toBe('Information system security');
    expect(sectionOf('irq.usesSso')?.title).toBe('Access, logging, change, backup');
    for (const q of irqQs) expect(sectionOf(q.id), q.id).toBeDefined();
  });

  it('holds one inactive questions requirement for Security with every setting null', () => {
    const r = requirement(def, IRQ_QUESTIONS_REQUIREMENT_ID);
    expect(r).toMatchObject({ kind: 'questions', domain: 'security', status: 'inactive', viewId: IRQ_QUESTIONS_VIEW_ID, contact: null });
    expect(r.settings).toEqual({ responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null });
    expect(def.doorRequirements?.filter((x) => x.kind === 'questions')).toHaveLength(1);
  });
});
