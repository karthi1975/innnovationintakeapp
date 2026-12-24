import { describe, expect, it } from 'vitest';
import { doorBase } from '../lint/doorFixtures.ts';
import { minimalDefinition } from '../lint/minimalDefinition.ts';
import type { RequirementSettings } from '../definitions/doors.ts';
import { INNOVATION_DEFINITION as DEF, IT_REQUEST_DEFINITION as IT } from '../definitions/seed/index.ts';
import { projectDefinitionForSubmitter, readsWholeDefinition } from './projectDefinition.ts';

const submitterDef = projectDefinitionForSubmitter(DEF);
const text = JSON.stringify(submitterDef);

describe('projectDefinitionForSubmitter (D-28: the browser renders the version a request is pinned to)', () => {
  it('keeps the views a stage lets the submitter edit, with their questions and sections, and the stage labels', () => {
    expect(submitterDef.views.map((v) => v.id)).toEqual(['round1', 'infoResponse']);
    const inViews = new Set(submitterDef.views.flatMap((v) => v.questionIds));
    expect(submitterDef.questions.map((q) => q.id).sort()).toEqual([...inViews].sort());
    expect(submitterDef.questions.map((q) => q.id)).toContain('basics.aiPurpose');
    expect(submitterDef.sections.map((s) => s.id).sort()).toEqual([...new Set(submitterDef.questions.map((q) => q.sectionId))].sort());
    expect(submitterDef.stages).toEqual(DEF.workflow.stages.map((s) => ({ id: s.id, label: s.label, kind: s.kind })));
    expect([submitterDef.typeId, submitterDef.version]).toEqual([DEF.typeId, DEF.version]);
  });

  it('leaves out every staff-only question, view and section', () => {
    for (const staffOnly of ['fact.', 'risk.', 'sec.', 'gov.', 'ops.', 'tech.', 'fin.', 'clin.', 'ux.']) {
      expect(submitterDef.questions.some((q) => q.id.startsWith(staffOnly)), staffOnly).toBe(false);
    }
    for (const view of ['round2', 'round3', 'governanceDecision']) expect(submitterDef.views.some((v) => v.id === view), view).toBe(false);
    for (const section of ['routingFacts', 'gov', 'risk', 'sec']) expect(submitterDef.sections.some((s) => s.id === section), section).toBe(false);
  });

  it('carries no routing rules, rubric, AI task settings, domains, workflow transitions or traceability notes', () => {
    for (const key of ['routing', 'rubrics', 'aiTasks', 'domains', 'workflow', 'transitions', 'basedOnVersion']) expect(submitterDef, key).not.toHaveProperty(key);
    const markers = [
      ...DEF.routing.rules.flatMap((r) => (r.mode === 'computed' ? [r.reason, r.reasonNotRouted] : [r.notice])),
      ...DEF.routing.examples.map((e) => e.label),
      ...DEF.rubrics.flatMap((r) => r.criteria.map((c) => c.guidance)),
      ...DEF.workflow.stages.map((s) => s.whatHappensNext),
      'IT Domain Routing Rules',
    ].filter((m) => m !== '');
    expect(markers.length).toBeGreaterThan(10);
    for (const m of markers) expect(text.includes(m), m).toBe(false);
    for (const q of submitterDef.questions) expect(q, q.id).not.toHaveProperty('source');
  });

  it('keeps what the renderer needs: labels, help, caption, conditions, page groups, layouts', () => {
    const phi = submitterDef.questions.find((q) => q.id === 'basics.phiDetail')!;
    expect(phi).toMatchObject({ label: DEF.questions.find((q) => q.id === 'basics.phiDetail')!.label, visibleWhen: { isTrue: { answer: 'basics.involvesPHI' } }, pageGroup: 'flags', required: true });
    expect(phi.caption).toBe('Describe the kinds of information only. Do not enter actual patient details.');
    expect(submitterDef.views.find((v) => v.id === 'round1')!.layout).toEqual(DEF.views.find((v) => v.id === 'round1')!.layout);
  });

  it('shows only context views that are themselves kept, and does not change its input', () => {
    const before = JSON.stringify(DEF);
    const again = projectDefinitionForSubmitter(DEF);
    expect(JSON.stringify(DEF)).toBe(before);
    const kept = new Set(again.views.map((v) => v.id));
    for (const v of again.views) for (const id of v.contextViewIds ?? []) expect(kept.has(id), `${v.id} -> ${id}`).toBe(true);
    expect(again.views.find((v) => v.id === 'infoResponse')!.contextViewIds).toEqual(['round1']);
  });
});

describe('projectDefinitionForSubmitter: routing the requester sees', () => {
  const itDef = projectDefinitionForSubmitter(IT);
  const itText = JSON.stringify(itDef);

  it('Innovation is unchanged: no domains, routing or workflow, and no other new key', () => {
    expect(Object.keys(submitterDef).sort()).toEqual(['questions', 'sections', 'stages', 'typeId', 'version', 'views']);
    for (const key of ['domains', 'routing', 'workflow']) expect(submitterDef).not.toHaveProperty(key);
  });

  it('never sends routing for a definition that has the coordinator confirm routing', () => {
    expect(IT.workflow.routingConfirmation).toBe('none');
    const confirmed = structuredClone(IT);
    delete confirmed.workflow.routingConfirmation;
    const p = projectDefinitionForSubmitter(confirmed);
    for (const key of ['domains', 'routing', 'workflow']) expect(p).not.toHaveProperty(key);
  });

  it('the IT request carries the domains (id and label only), the rules and the one workflow setting', () => {
    expect(itDef.workflow).toEqual({ routingConfirmation: 'none' });
    expect(itDef.domains).toEqual(IT.domains.map((d) => ({ id: d.id, label: d.label })));
    expect(itDef.routing!.rules.map((r) => r.domain)).toEqual(IT.routing.rules.map((r) => r.domain));
    expect(itDef.routing!.derivedFacts).toEqual(IT.routing.derivedFacts);
    for (const r of itDef.routing!.rules) expect(r, r.domain).not.toHaveProperty('source');
  });

  it('R14: carries no routing examples and no AI routing criteria, not even as an empty list of them', () => {
    const withCriteria = structuredClone(IT);
    withCriteria.routing.criteria = [{ id: 'crit-1', domain: 'security', text: 'HIDE-CRITERION-TEXT', examples: ['HIDE-CRITERION-EXAMPLE'] } as never];
    expect(IT.routing.examples.length).toBeGreaterThan(0);
    const mine = projectDefinitionForSubmitter(withCriteria);
    const text = JSON.stringify(mine);
    expect(text).not.toContain('HIDE-CRITERION');
    for (const e of IT.routing.examples) expect(text.includes(e.label), e.id).toBe(false);
    expect(mine.routing).not.toHaveProperty('criteria');
    expect(mine.routing!.examples).toEqual([]);
  });

  it('still omits transitions, stage details, rubrics, AI task settings, staff-only questions and door answers', () => {
    expect(itDef.workflow).not.toHaveProperty('transitions');
    expect(itDef.workflow).not.toHaveProperty('stages');
    for (const key of ['rubrics', 'aiTasks', 'transitions', 'basedOnVersion']) expect(itDef, key).not.toHaveProperty(key);
    const shown = new Set(itDef.questions.map((q) => q.id));
    const visibleViews = new Set(itDef.views.map((v) => v.id));
    for (const v of IT.views) if (!visibleViews.has(v.id)) for (const id of v.questionIds) if (!IT.views.some((o) => visibleViews.has(o.id) && o.questionIds.includes(id))) expect(shown.has(id), id).toBe(false);
    for (const s of IT.workflow.stages) if (s.whatHappensNext !== '') expect(itText.includes(s.whatHappensNext), s.id).toBe(false);
    for (const q of itDef.questions) expect(q, q.id).not.toHaveProperty('source');
  });

  it('a requester\'s copy keeps each question\'s cues and ai.negativeOptions, so the check page can run in the browser (C2)', () => {
    const withNeg = structuredClone(IT);
    const q = withNeg.questions.find((x) => x.id === 'route.usesAI')!;
    q.ai = { negativeOptions: ['no', 'unsure'] };
    const mine = projectDefinitionForSubmitter(withNeg);
    const cued = IT.questions.filter((x) => x.cues !== undefined);
    expect(cued.length).toBeGreaterThan(0);
    for (const c of cued) expect(mine.questions.find((x) => x.id === c.id)?.cues, c.id).toEqual(c.cues);
    expect(mine.questions.find((x) => x.id === 'route.usesAI')?.ai?.negativeOptions).toEqual(['no', 'unsure']);
    // Innovation has none, and gains none.
    expect(submitterDef.questions.some((x) => 'cues' in x)).toBe(false);
  });

  it('every question or fact a routing rule reads is one the requester answers, or a derived fact', () => {
    const refs = [...JSON.stringify(IT.routing.rules.map((r) => (r.mode === 'computed' ? r.when : r.factIds))).matchAll(/"answer":"([^"]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(5);
    const round1 = new Set(itDef.views.find((v) => v.id === 'round1')!.questionIds);
    for (const id of new Set(refs)) expect(round1.has(id), id).toBe(true);
    const facts = new Set(IT.routing.derivedFacts.map((f) => f.id));
    for (const m of JSON.stringify(IT.routing.rules).matchAll(/"fact":"([^"]+)"/g)) expect(facts.has(m[1]!), m[1]).toBe(true);
  });
});

describe('readsWholeDefinition', () => {
  it('is true for a BA, an admin and a domain reviewer, false for everyone else', () => {
    expect(readsWholeDefinition({ roles: ['ba'] })).toBe(true);
    expect(readsWholeDefinition({ roles: ['admin'] })).toBe(true);
    expect(readsWholeDefinition({ roles: ['domain:security'] })).toBe(true);
    expect(readsWholeDefinition({ roles: ['submitter', 'domain:legal'] })).toBe(true);
    expect(readsWholeDefinition({ roles: ['submitter'] })).toBe(false);
    expect(readsWholeDefinition({ roles: [] })).toBe(false);
  });
});

describe('projectDefinitionForSubmitter: IT-domain requirements', () => {
  const withSettings = (id: string, settings: Partial<RequirementSettings>) => {
    const d = doorBase();
    for (const r of d.doorRequirements!) r.settings = { ...r.settings, responsible: ['reviewer'], submitterSees: 'nothing' };
    const r = d.doorRequirements!.find((x) => x.id === id)!;
    r.settings = { ...r.settings, ...settings };
    return d;
  };

  it('a definition with no door requirements projects exactly as before (no door keys at all)', () => {
    expect(Object.keys(submitterDef).sort()).toEqual(['questions', 'sections', 'stages', 'typeId', 'version', 'views']);
    const bare = projectDefinitionForSubmitter(minimalDefinition());
    for (const k of ['doorRequirements', 'documentKinds', 'doorProfiles']) expect(bare, k).not.toHaveProperty(k);
  });

  it('gives nothing when submitterSees is nothing and the submitter is not responsible', () => {
    const p = projectDefinitionForSubmitter(withSettings('r.ext', {}));
    expect(p).not.toHaveProperty('doorRequirements');
    expect(p).not.toHaveProperty('documentKinds');
    expect(JSON.stringify(p)).not.toContain('intake-desk@example.org');
    expect(p.views.some((v) => v.id === 'dv1' || v.id === 'dv2')).toBe(false);
  });

  it('gives a requirement the submitter is responsible for, with its contacts, and nothing of the others', () => {
    const p = projectDefinitionForSubmitter(withSettings('r.ext', { responsible: ['submitter', 'reviewer'] }));
    expect(p.doorRequirements!.map((r) => r.id)).toEqual(['r.ext']);
    const ext = p.doorRequirements![0]!;
    expect(ext).toMatchObject({ kind: 'externalForm', system: 'Example Portal', ownerContact: { email: 'intake-desk@example.org' } });
    expect(ext).not.toHaveProperty('source');
    expect(ext).not.toHaveProperty('openQuestions');
    expect(ext.settings).toEqual({ responsible: ['submitter', 'reviewer'], submitterSees: 'nothing' });
    expect(p).not.toHaveProperty('doorProfiles');
    expect(JSON.stringify(p)).not.toContain('Business case');
  });

  it('gives its kind of document and its door views for a required document, and the kinds of no other', () => {
    const p = projectDefinitionForSubmitter(withSettings('r.doc', { responsible: ['submitter'] }));
    expect(p.doorRequirements!.map((r) => r.id)).toEqual(['r.doc']);
    expect(p.documentKinds!.map((k) => k.id)).toEqual(['k1']);
    expect(p.views.map((v) => v.id)).toContain('dv2');
    expect(p.views.map((v) => v.id)).not.toContain('dv1');
    const other = projectDefinitionForSubmitter(withSettings('r.ext', { responsible: ['submitter'] }));
    expect(other).not.toHaveProperty('documentKinds');
  });

  it('gives a requirement whose content the submitter may see, even when someone else does the work', () => {
    const p = projectDefinitionForSubmitter(withSettings('r.pd', { submitterSees: 'statusAndContent' }));
    expect(p.doorRequirements!.map((r) => r.id)).toEqual(['r.pd']);
    const status = projectDefinitionForSubmitter(withSettings('r.pd', { submitterSees: 'status' }));
    expect(status).not.toHaveProperty('doorRequirements');
  });

  it('leaves out an inactive requirement', () => {
    const d = withSettings('r.ext', { responsible: ['submitter'] });
    d.doorRequirements!.find((r) => r.id === 'r.ext')!.status = 'inactive';
    expect(projectDefinitionForSubmitter(d)).not.toHaveProperty('doorRequirements');
  });
});
