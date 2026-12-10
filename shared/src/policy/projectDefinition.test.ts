import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION as DEF } from '../definitions/seed/index.ts';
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
