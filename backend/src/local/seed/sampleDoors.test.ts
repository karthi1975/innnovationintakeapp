import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { lintDefinition } from '@intake/shared/lint/index';
import { describe, expect, it } from 'vitest';
import { apiFor, PEOPLE } from '../../../test/helpers/api.ts';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { listVersions } from '../../usecases/admin/versions.ts';
import { runSeed } from './index.ts';
import { SAMPLE_SETUP_NOTE } from './sampleDoors.ts';

const setUp = async () => {
  const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE });
  const report = await runSeed(rt.deps, [], { sampleSetup: true });
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  return { rt, report, def };
};

describe('sample door set-up (ARCH-local-mock 2.3, L05)', () => {
  it('publishes version 2 with the note, as a new version and not a change to version 1', async () => {
    const { rt, report } = await setUp();
    expect(report.sampleSetup).toBe(true);
    expect(await rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
    expect((await rt.deps.definitions.getPublished('innovation'))!.version).toBe(2);
    expect(SAMPLE_SETUP_NOTE).toBe('LOCAL SAMPLE SET-UP — not a decision. O-19 to O-32 are still open.');
    const listed = await listVersions(rt.deps, PEOPLE['ada']!, 'innovation');
    expect(listed.items.find((i) => i.version === 2)).toMatchObject({ notes: SAMPLE_SETUP_NOTE, publishedBy: 'Ada Park' });
    const v1 = (await rt.deps.definitions.getPublished('innovation', 1))!;
    expect(v1.doorRequirements ?? []).toEqual([]);
  });

  it('switches on the sample requirements with the sample settings, and every one is marked', async () => {
    const { def } = await setUp();
    const byId = new Map((def.doorRequirements ?? []).map((r) => [r.id, r]));
    const on = ['data.edwIntake', 'security.irq', 'security.hecvat', 'compliance.hecvat', 'applications.hecvat', 'applications.lbcFields', 'applications.lbcDocument'];
    for (const id of on) expect(byId.get(id), id).toMatchObject({ status: 'active', sampleSetup: true });
    expect(byId.get('data.edwIntake')!.settings).toEqual({ responsible: ['reviewer'], openIn: ['domainReview'], blocks: { signOff: true, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'statusAndContent' });
    expect(byId.get('security.irq')!.settings).toMatchObject({ responsible: ['reviewer'], openIn: ['domainReview', 'governance', 'decided'], submitterSees: 'nothing', appliesWhen: 'always' });
    const irq = byId.get('security.irq')!;
    if (irq.kind !== 'externalForm') throw new Error('irq is an outside form');
    expect(irq.formUrl).toBe('https://example.org/sample-irq-form');
    expect(irq.ownerContact).not.toBeNull();
    expect(irq.helpContact).not.toBeNull();
    const hecvat = byId.get('security.hecvat')!;
    expect(hecvat.settings).toMatchObject({ responsible: ['ba', 'reviewer'], openIn: ['domainReview', 'governance'], blocks: { signOff: false, transitionIds: ['toGovernance'] }, submitterSees: 'status' });
    expect(hecvat.settings.appliesWhen).toMatchObject({ isTrue: { answer: 'fact.hasAgreement' } });
    expect(hecvat.kind === 'requiredDocument' && hecvat.allowRecordedElsewhere).toBe(true);
    expect(byId.get('applications.lbcFields')!.settings).toMatchObject({ responsible: ['submitter', 'ba'], openIn: ['assessment', 'domainReview'], blocks: { signOff: false, transitionIds: [] }, submitterSees: 'statusAndContent' });
    expect(byId.get('applications.lbcDocument')!.settings).toMatchObject({ responsible: ['ba'], openIn: ['domainReview', 'governance'], blocks: { signOff: false, transitionIds: ['recordDecision'] }, submitterSees: 'statusAndContent' });
    expect(def.aiTasks.find((t) => t.kind === 'domainScore')!.documentKindIds).toEqual(['hecvat']);
  });

  it('marks as required, in the sample only, the EDW intake questions the Data sign-off needs and the HECVAT result field', async () => {
    const { def } = await setUp();
    const required = def.questions.filter((q) => q.scope === 'door' && q.required === true).map((q) => q.id).sort();
    expect(required).toEqual(['door.customerLocation', 'door.dataPurpose', 'door.hecvatOutcome', 'door.needsData']);
    // The shared question and the notes stay optional, and the shipped library does not require any door question.
    expect(def.questions.find((q) => q.id === 'door.inScope')!.required).not.toBe(true);
    expect(def.questions.find((q) => q.id === 'door.hecvatNotes')!.required).not.toBe(true);
    // Every requirement whose view holds one is marked as sample.
    for (const id of ['data.edwIntake', 'security.hecvat', 'compliance.hecvat', 'applications.hecvat']) expect(def.doorRequirements!.find((r) => r.id === id)!.sampleSetup, id).toBe(true);
  });

  it('leaves legal.contract and architecture.quote inactive with every setting not decided', async () => {
    const { def } = await setUp();
    for (const id of ['legal.contract', 'architecture.quote']) {
      const r = def.doorRequirements!.find((x) => x.id === id)!;
      expect(r.status).toBe('inactive');
      expect(r.settings).toEqual({ responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null });
      expect(r.contact).toBeNull();
    }
  });

  it('marks every profile and every active requirement, uses only made-up contacts at example.test, and lints with no errors', async () => {
    const { def } = await setUp();
    expect(def.doorProfiles!.length).toBe(6);
    for (const p of def.doorProfiles!) {
      expect(p.sampleSetup, p.domain).toBe(true);
      expect(p.contacts.length, p.domain).toBe(1);
      // The profile and its made-up contact say which open question they stand in for: who answers for each IT domain (O-19).
      expect(p.openQuestions, p.domain).toEqual(['O-19']);
    }
    for (const r of def.doorRequirements!.filter((x) => x.status === 'active')) expect(r.sampleSetup, r.id).toBe(true);
    const emails: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v !== null && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (k === 'email' && typeof x === 'string') emails.push(x);
          else walk(x);
        }
      }
    };
    walk([def.doorRequirements, def.doorProfiles, def.documentKinds]);
    expect(emails.length).toBeGreaterThan(0);
    for (const e of emails) expect(e).toMatch(/@example\.test$/);
    const lint = lintDefinition(def);
    expect(lint.errors).toEqual([]);
    expect(lint.warnings.filter((w) => w.rule === 'door-sample-setup').length).toBe(def.doorProfiles!.length + def.doorRequirements!.filter((r) => r.sampleSetup === true).length);
  });

  it('running the seed again adds nothing', async () => {
    const { rt } = await setUp();
    const again = await runSeed(rt.deps, [], { sampleSetup: true });
    expect(again.sampleSetup).toBe(false);
    expect(await rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
  });

  it('without the option the seed behaves as before: version 1 only, no sample marker, report says no set-up', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    const report = await runSeed(rt.deps, []);
    expect(report.sampleSetup).toBe(false);
    expect(await rt.deps.definitions.listVersions('innovation')).toEqual([1]);
    const def = (await rt.deps.definitions.getPublished('innovation'))!;
    expect(JSON.stringify(def)).not.toContain('sampleSetup');
  });

  it('opens the sample admin draft on top of version 2, with its two edits, once', async () => {
    const { rt, report } = await setUp();
    expect(report.sampleDraftCreated).toBe(true);
    const draft = (await rt.deps.definitionStore.getDraft('innovation'))!;
    expect(draft).toMatchObject({ basedOnVersion: 2, dirty: true });
    expect(draft.entityRevs?.['question:basics.title']?.rev).toBe(draft.revision - 1);
    expect(draft.entityRevs?.['question:sec.auditability']?.rev).toBe(draft.revision);
    const again = await runSeed(rt.deps, [], { sampleSetup: true });
    expect(again.sampleDraftCreated).toBe(false);
  });

  it('the marker reaches the browser in the doors overview of a request on the new version', async () => {
    const { rt } = await setUp();
    const call = apiFor(rt.deps);
    const made = await call('submissions.create', 'sam', { body: { typeId: 'innovation' } });
    expect(made.status).toBe(201);
    const overview = await call('doors.get', 'bea', { params: { id: (made.body.view ?? made.body.submission).id as string } });
    expect(overview.status).toBe(200);
    const views = overview.body.requirements as { requirementId: string; sampleSetup?: true }[];
    expect(views.length).toBeGreaterThan(0);
    for (const v of views) expect(v.sampleSetup, v.requirementId).toBe(true);
    expect(views.map((v) => v.requirementId)).not.toContain('legal.contract');
    // Each item also says which open questions it stands in for, so a screen can name them.
    const open = (id: string) => (overview.body.requirements as { requirementId: string; openQuestions?: string[] }[]).find((v) => v.requirementId === id)?.openQuestions;
    expect(open('security.irq')).toEqual(['O-22']);
    expect(open('security.hecvat')).toEqual(['O-23']);
  });
});

describe('the shipped definition and library stay free of sample data', () => {
  it('no file under shared/src/definitions/{seed,library} mentions sampleSetup', () => {
    const root = join(__dirname, '../../../../shared/src/definitions');
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(join(root, 'seed'));
    walk(join(root, 'library'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toContain('sampleSetup');
  });
});
