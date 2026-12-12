// The three task modules on their own: what a model answer becomes, and what each prompt carries. The route-level rules are in the
// *.api.test.ts files beside this one.
import { describe, expect, it } from 'vitest';
import { RUBRICS } from '@intake/shared/definitions/seed/rubric';
import type { SourceSection } from '../../src/ai/sourceText.ts';
import { buildCommitteeSummaryRequest, interpretCommitteeSummary } from '../../src/ai/tasks/committeeSummary.ts';
import { buildDomainScoreRequest, interpretDomainScore, rubricFor } from '../../src/ai/tasks/domainScore.ts';
import { buildFollowUpsRequest, checkFollowUpFields, interpretFollowUps } from '../../src/ai/tasks/followUps.ts';

const sections: SourceSection[] = [{ tag: 'answers', lines: [{ label: 'What is it?', text: 'A text reminder service for visits.' }, { label: 'Why?', text: 'Patients miss visits today.' }] }];
const rubric = RUBRICS[0]!;
const domain = 'security';

describe('interpretDomainScore', () => {
  const rating = (id: string, score: number, quote = 'text reminder service') => ({ id, score, note: 'Because.', quote });

  it('computes the weighted score over the criteria that were rated and lists the ones that were not', () => {
    const out = interpretDomainScore({ criteria: [rating('strategicFit', 5), rating('financialViability', 2, 'miss visits today')], rationale: 'ok' }, { rubric, domain, sections });
    expect(out.payload).toMatchObject({ score: 3.5, rubricId: rubric.id, sample: true, domain, unratedCriterionIds: ['patientAndClinicalValue', 'feasibilityAndRisk'] });
    expect(out.payload!.criteria.map((c) => c.id)).toEqual(['strategicFit', 'financialViability']);
    expect(out.drops).toEqual([]);
  });

  it('drops an unknown criterion, a repeat, a score off the scale or not whole, and a quote that is not in the text', () => {
    const out = interpretDomainScore(
      { criteria: [rating('strategicFit', 4), rating('strategicFit', 1), rating('nope', 3), rating('financialViability', 2.5), rating('feasibilityAndRisk', 0), rating('patientAndClinicalValue', 3, 'invented words')], rationale: '' },
      { rubric, domain, sections },
    );
    expect(out.payload!.criteria.map((c) => c.id)).toEqual(['strategicFit']);
    expect(out.drops.map((d) => d.reason).sort()).toEqual(['quote', 'shape', 'unknownKey', 'value', 'value']);
    // No rationale from the model: the kept notes stand in.
    expect(out.payload!.rationale).toBe('Because.');
  });

  it('keeps no draft when nothing survives, and refuses an answer that is not the agreed shape', () => {
    expect(interpretDomainScore({ criteria: [], rationale: '' }, { rubric, domain, sections }).payload).toBeUndefined();
    expect(() => interpretDomainScore('not an object', { rubric, domain, sections })).toThrow();
    expect(() => interpretDomainScore({ rationale: 'x' }, { rubric, domain, sections })).toThrow();
  });

  it('the prompt lists every criterion with its guidance, the scale, and the answers last in a tagged block', () => {
    const req = buildDomainScoreRequest({ rubric, domainLabel: 'Security', sections, mode: 'json_schema' });
    const user = req.messages[1]!.content;
    for (const c of rubric.criteria) expect(user).toContain(c.id);
    expect(user).toContain('Domain under review: Security');
    expect(user.lastIndexOf('<answers>')).toBeGreaterThan(user.indexOf('Criteria:'));
    const props = (req.jsonSchema['properties'] as { criteria: { items: { properties: { id: { enum: string[] }; score: { enum: number[] } } } } }).criteria.items.properties;
    expect(props.id.enum).toEqual(rubric.criteria.map((c) => c.id));
    expect(props.score.enum).toEqual([1, 2, 3, 4, 5]);
    // json_object mode spells the schema out in the prompt, as the prefill task does.
    expect(buildDomainScoreRequest({ rubric, domainLabel: 'Security', sections, mode: 'json_object' }).messages[1]!.content).toContain('JSON Schema');
  });

  it('a rubric is chosen per domain: its own first, the task’s "overall" one otherwise, none when it is for another domain', () => {
    const def = { rubrics: [rubric, { ...rubric, id: 'legal-only', domain: 'legal' }] };
    expect(rubricFor(def, { rubricId: rubric.id }, 'security')?.id).toBe(rubric.id);
    expect(rubricFor(def, { rubricId: rubric.id }, 'legal')?.id).toBe('legal-only');
    expect(rubricFor({ rubrics: [{ ...rubric, domain: 'legal' }] }, { rubricId: rubric.id }, 'security')).toBeUndefined();
  });
});

describe('interpretCommitteeSummary', () => {
  it('keeps the summary and only the supporting quotes found in the text (at most five, no repeats)', () => {
    const out = interpretCommitteeSummary({ summary: ' A page. ', quotes: ['text reminder service', 'text reminder service', 'invented', 7, 'miss visits'] }, sections);
    expect(out.payload).toEqual({ text: 'A page.', quotes: ['text reminder service', 'miss visits'] });
    expect(out.drops.map((d) => d.reason).sort()).toEqual(['quote', 'shape']);
  });

  it('is no draft when the summary is empty or too long, and an error when it is not text', () => {
    expect(interpretCommitteeSummary({ summary: '', quotes: [] }, sections).payload).toBeUndefined();
    expect(interpretCommitteeSummary({ summary: 'x'.repeat(4001), quotes: [] }, sections).drops).toHaveLength(1);
    expect(() => interpretCommitteeSummary({ summary: 5 }, sections)).toThrow();
  });

  it('the prompt carries the answers in a tagged block and nothing about who submitted', () => {
    const req = buildCommitteeSummaryRequest({ sections, mode: 'json_schema' });
    expect(req.messages[1]!.content).toBe('<answers>\nWhat is it?: A text reminder service for visits.\nWhy?: Patients miss visits today.\n</answers>');
  });
});

describe('interpretFollowUps', () => {
  const q = (over: Record<string, unknown> = {}) => ({ label: 'Which clinics start first?', help: 'Name them.', type: 'longText', options: [], rationale: 'Scope.', evidence: [{ quote: 'text reminder service' }], ...over });

  it('keeps registered types with verified evidence, gives choices ids o1.., and ignores options on another type', () => {
    const out = interpretFollowUps({ questions: [q(), q({ label: 'How do patients agree?', type: 'singleChoice', options: ['At signup', 'At the visit'] }), q({ label: 'Will you keep the messages?', type: 'yesNo', options: ['ignored'] })] }, { sections, maxItems: 5, asked: [] });
    expect(out.kept.map((k) => k.type)).toEqual(['longText', 'singleChoice', 'yesNo']);
    expect(out.kept[1]!.options).toEqual([{ id: 'o1', label: 'At signup' }, { id: 'o2', label: 'At the visit' }]);
    expect(out.kept[2]!.options).toBeUndefined();
    expect(out.kept[0]!.evidence).toEqual([{ quote: 'text reminder service', source: 'What is it?' }]);
  });

  it('drops a repeat of another proposal or of a question already asked, any unverified quote, and the cap', () => {
    const out = interpretFollowUps(
      { questions: [q(), q({ label: ' WHICH clinics start first? ' }), q({ label: 'Already asked before?' }), q({ label: 'Second quote is invented?', evidence: [{ quote: 'text reminder' }, { quote: 'made up' }] }), q({ label: 'Third one is fine?' }), q({ label: 'Fourth one is over the cap?' })] },
      { sections, maxItems: 2, asked: ['already asked before?'] },
    );
    expect(out.kept.map((k) => k.label)).toEqual(['Which clinics start first?', 'Third one is fine?']);
    expect(out.drops.map((d) => d.reason).sort()).toEqual(['quote', 'shape', 'value', 'value']);
  });

  it('the prompt names the cap and the questions already asked, and its schema holds the cap and the registered types', () => {
    const req = buildFollowUpsRequest({ sections, asked: ['Already asked?'], maxItems: 3, mode: 'json_schema' });
    expect(req.messages[1]!.content).toContain('at most 3');
    expect(req.messages[1]!.content).toContain('- Already asked?');
    const items = (req.jsonSchema['properties'] as { questions: { maxItems: number; items: { properties: { type: { enum: string[] } } } } }).questions;
    expect(items.maxItems).toBe(3);
    expect(items.items.properties.type.enum).toEqual(['longText', 'yesNo', 'singleChoice']);
  });

  it('the one wording check serves the AI’s proposal and the analyst’s edit', () => {
    expect(checkFollowUpFields({ label: 'A fine question?', type: 'yesNo' })).toMatchObject({ ok: true });
    expect(checkFollowUpFields({ label: 'A fine question?', type: 'singleChoice', options: ['a', 'b'] })).toMatchObject({ ok: true, fields: { options: [{ id: 'o1' }, { id: 'o2' }] } });
    expect(checkFollowUpFields({ label: 'x', type: 'yesNo' })).toMatchObject({ ok: false, fieldErrors: { label: expect.any(Array) } });
    expect(checkFollowUpFields({ label: 'A fine question?', type: 'singleChoice', options: ['a'] })).toMatchObject({ ok: false, fieldErrors: { options: expect.any(Array) } });
  });
});
