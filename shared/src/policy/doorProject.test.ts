import { describe, expect, it } from 'vitest';
import { owner, otherSubmitter } from '../engine/workflow/fixture.ts';
import { inReview, legalDoc, mkDef, mkDoors, secIrq, secQuestions } from '../engine/workflow/doorsFixture.ts';
import type { DoorsInput } from '../engine/doors/types.ts';
import { projectDefinitionForSubmitter, projectForSubmitter, type SubmitterView } from './index.ts';

const AT = '2026-03-01T00:00:00.000Z';
const project = (reqs: Parameters<typeof mkDef>[0], doors: DoorsInput | undefined, phi = false): SubmitterView => {
  const r = projectForSubmitter(mkDef(reqs), owner, { submission: inReview(phi), history: [], attachments: [], ...(doors ? { doors } : {}) });
  if (!r.ok) throw new Error(r.reasons.join());
  return r.view;
};
const text = (v: unknown): string => JSON.stringify(v);

/** Staff-typed value (working copy) and its committed counterpart. */
const staffTyped = (): DoorsInput => mkDoors({}, { 'door.sec': 'HIDE-WORKING-VALUE', 'door.sec2': 'HIDE-WORKING-TWO' });
const committed = (): DoorsInput => {
  const d = staffTyped();
  d.doorAnswers.visibleAnswers = { 'door.sec': { value: 'SHOW-COMMITTED-VALUE', publishedAt: AT } };
  return d;
};

describe('Submitter projection of door work follows submitterSees', () => {
  it('nothing: the requirement is left out and no door text reaches the view', () => {
    const v = project([secQuestions({ submitterSees: 'nothing' })], committed());
    expect(v.doors).toBeUndefined();
    expect(text(v)).not.toMatch(/SHOW-COMMITTED|HIDE-|Security questions/);
  });

  it('an undecided setting (null) is treated as nothing', () => {
    expect(project([secQuestions({ submitterSees: null })], committed()).doors).toBeUndefined();
  });

  it('status: the state in words, never content', () => {
    const v = project([secQuestions({ submitterSees: 'status' })], committed());
    expect(v.doors).toEqual([{ requirementId: 'security.q', domain: 'security', label: 'Security questions', state: 'complete', reason: '' }]);
    expect(text(v)).not.toMatch(/SHOW-COMMITTED|HIDE-/);
  });

  it('a complete item with nothing saved says so (nothingSaved), and one with something saved does not', () => {
    const base = mkDef([secQuestions({ submitterSees: 'status' })]);
    const optional = { ...base, questions: base.questions.map((q) => (q.scope === 'door' ? { ...q, required: false } : q)) };
    const view = (doors: DoorsInput) => {
      const r = projectForSubmitter(optional, owner, { submission: inReview(false), history: [], attachments: [], doors });
      if (!r.ok) throw new Error(r.reasons.join());
      return r.view.doors?.[0];
    };
    expect(view(mkDoors({}, {}))).toMatchObject({ state: 'complete', nothingSaved: true });
    expect(view(staffTyped())).toMatchObject({ state: 'complete' });
    expect(view(staffTyped())).not.toHaveProperty('nothingSaved');
  });

  it('statusAndContent: committed values only, never a staff working value', () => {
    const v = project([secQuestions({ submitterSees: 'statusAndContent', responsible: ['ba'] })], committed());
    expect(v.doors?.[0]?.content).toEqual({ answers: { 'door.sec': 'SHOW-COMMITTED-VALUE' } });
    expect(text(v)).not.toContain('HIDE-');
  });

  it('statusAndContent with nothing committed shows status and no content', () => {
    const v = project([secQuestions({ submitterSees: 'statusAndContent', responsible: ['ba'] })], staffTyped());
    expect(v.doors?.[0]?.content).toBeUndefined();
    expect(text(v)).not.toContain('HIDE-');
  });

  it('statusAndContent: the owner sees their own answers when they are the only one who answers', () => {
    const v = project([secQuestions({ submitterSees: 'statusAndContent', responsible: ['submitter'] })], mkDoors({}, { 'door.sec': 'SHOW-MINE' }));
    expect(v.doors?.[0]?.content).toEqual({ answers: { 'door.sec': 'SHOW-MINE' } });
  });

  it('statusAndContent: external form tracking shows the status label and reference', () => {
    const progress = [{ requirementId: 'security.irq', domain: 'security', version: 1, externalForm: { statusId: 'completed', reference: 'RITM-1', by: { oid: 'u', name: 'U' }, at: AT } }];
    const v = project([secIrq({ submitterSees: 'statusAndContent' })], mkDoors({ progress }));
    expect(v.doors?.[0]).toMatchObject({ state: 'complete', content: { externalForm: { status: 'Completed', reference: 'RITM-1' } } });
  });

  it('shows each requirement under its own setting', () => {
    const v = project([secQuestions({ submitterSees: 'status' }), legalDoc({ submitterSees: 'nothing' })], mkDoors(), true);
    expect(v.doors?.map((d) => d.requirementId)).toEqual(['security.q']);
  });

  it('leaves out requirements that are inactive or do not apply', () => {
    const v = project([{ ...secQuestions(), status: 'inactive' }, legalDoc()], mkDoors(), false);
    expect(v.doors).toBeUndefined();
  });

  it('door answers never appear among the request answers', () => {
    const v = project([secQuestions({ submitterSees: 'statusAndContent' })], committed());
    expect(Object.keys(v.answers).filter((k) => k.startsWith('door.'))).toEqual([]);
  });

  it('without door state the view is exactly as before', () => {
    const reqs = [secQuestions({ submitterSees: 'statusAndContent' })];
    const a = project(reqs, undefined);
    expect('doors' in a).toBe(false);
    expect(a).toEqual(project([], undefined));
  });

  it('another person still gets nothing', () => {
    const r = projectForSubmitter(mkDef([secQuestions()]), otherSubmitter, { submission: inReview(), history: [], attachments: [], doors: mkDoors() });
    expect(r.ok).toBe(false);
  });
});

describe('projectDefinitionForSubmitter and door views', () => {
  const ids = (reqs: Parameters<typeof mkDef>[0]) => projectDefinitionForSubmitter(mkDef(reqs)).views.map((v) => v.id);

  it('includes the door view of an active requirement the submitter is responsible for', () => {
    expect(ids([secQuestions({ responsible: ['submitter', 'ba'] })])).toContain('door.sec');
    const d = projectDefinitionForSubmitter(mkDef([secQuestions({ responsible: ['submitter'] })]));
    expect(d.questions.map((q) => q.id)).toEqual(expect.arrayContaining(['door.sec', 'door.sec2']));
  });

  it('leaves it out when the submitter is not responsible, or the requirement is inactive or undecided', () => {
    expect(ids([secQuestions({ responsible: ['ba'] })])).not.toContain('door.sec');
    expect(ids([secQuestions({ responsible: ['reviewer'] })])).not.toContain('door.sec');
    expect(ids([secQuestions({ responsible: null })])).not.toContain('door.sec');
    expect(ids([{ ...secQuestions({ responsible: ['submitter'] }), status: 'inactive' }])).not.toContain('door.sec');
  });

  it('is unchanged for a definition without door requirements', () => {
    expect(ids([])).toEqual(['round1', 'infoResponse']);
  });
});
