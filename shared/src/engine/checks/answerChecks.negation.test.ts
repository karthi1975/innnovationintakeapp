// M1 (QA ai-routing-adds): the word check before Send does not fire when the cue phrase sits in a negated clause ("No patient data is
// used"). Five negated and five plain sentences for each of the three cue groups of the IT request. Made-up sentences only.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '../../definitions/seed/itRequest.ts';
import { answerChecks } from './answerChecks.ts';

const BASE = { 'route.existingService': 'yes', 'route.agreement': 'no', 'route.nonPublicData': 'no', 'route.usesAI': 'no' } as const;
const run = (text: string, q: string) => answerChecks(IT_REQUEST_DEFINITION, { ...BASE, 'basics.ideaNarrative': text }).filter((c) => c.questionId === q);

const GROUPS: { name: string; q: string; negated: string[]; plain: string[] }[] = [
  {
    name: 'agreement (terms of use, data-use agreement, business associate agreement, memorandum of understanding)',
    q: 'route.agreement',
    negated: [
      'No terms of use apply to this tool.',
      'We do not need a business associate agreement.',
      'The tool is free and there is no data-use agreement to sign.',
      'Nothing like a memorandum of understanding is involved.',
      'The vendor never asked us to accept terms of use.',
    ],
    plain: [
      'The vendor wants us to accept their terms of use before the pilot.',
      'A business associate agreement must be signed first.',
      'We need a data-use agreement with the partner clinic.',
      'A memorandum of understanding will cover the shared work.',
      'The room booking tool comes with terms of use that our office must accept.',
    ],
  },
  {
    name: 'nonpublic data (patient, employee, student, financial, research, confidential business data)',
    q: 'route.nonPublicData',
    negated: [
      'No patient data is used.',
      'The report never touches employee data.',
      'It holds nothing that is student data.',
      'There is no financial data in the sheet.',
      'We will not store research data or confidential business data.',
    ],
    plain: [
      'The report reads patient data from the scheduling system.',
      'It lists employee data for each clinic.',
      'The sheet holds student data about practicum hours.',
      'Monthly financial data is copied into the dashboard.',
      'The tool keeps confidential business data about vendor prices.',
    ],
  },
  {
    name: 'AI (generative AI, predictive models, automated recommendations, image recognition, natural-language processing, artificial intelligence, machine learning)',
    q: 'route.usesAI',
    negated: [
      'It does not use machine learning.',
      'Unlike the old system it does not use artificial intelligence.',
      'There is no generative AI in this tool.',
      'The tool never relies on predictive models.',
      'We are not adding image recognition or natural-language processing.',
    ],
    plain: [
      'The tool uses machine learning to rank room requests.',
      'It relies on predictive models for no-show risk.',
      'A generative AI assistant drafts the reply letters.',
      'The camera uses image recognition to count chairs.',
      'The vendor adds automated recommendations to the dashboard.',
    ],
  },
];

describe('the word check ignores a cue phrase inside a negated clause (M1)', () => {
  for (const g of GROUPS) {
    describe(g.name, () => {
      it.each(g.negated)('raises nothing for the negated sentence: %s', (text) => {
        expect(run(text, g.q)).toEqual([]);
      });
      it.each(g.plain)('still raises the check for the plain sentence: %s', (text) => {
        const checks = run(text, g.q);
        expect(checks).toHaveLength(1);
        expect(checks[0]).toMatchObject({ answer: 'no', suggested: 'yes', quote: text, negatedNearby: false });
      });
    });
  }

  it('a plain sentence after a negated one still raises, with the plain sentence as the quote', () => {
    const checks = run('No patient data is used in the old report. The new one reads patient data from the scheduling system.', 'route.nonPublicData');
    expect(checks).toHaveLength(1);
    expect(checks[0]!.quote).toBe('The new one reads patient data from the scheduling system.');
  });

  it('a negation in an earlier clause of the same sentence does not hide a cue in a later clause', () => {
    expect(run('There is no budget yet, but the tool keeps patient data about clinic visits.', 'route.nonPublicData')).toHaveLength(1);
  });
});

describe('a negation after the phrase, in the same clause (M1)', () => {
  it.each(['Patient data is not used in this report.', 'Machine learning is never part of this tool.', 'A data-use agreement is not needed.'])('raises nothing: %s', (text) => {
    for (const q of ['route.nonPublicData', 'route.usesAI', 'route.agreement']) expect(run(text, q), q).toEqual([]);
  });
});

describe('a phrase that occurs twice in one sentence (R10)', () => {
  it('raises the check when a later mention is not negated, though an earlier one is', () => {
    const text = 'No patient data is stored in the old report and patient data is shown to nurses in the new one.';
    const checks = run(text, 'route.nonPublicData');
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ quote: text, phrase: 'patient data' });
  });

  it('a plain mention first and a negated one later still raises', () => {
    expect(run('Nurses see patient data and no patient data leaves the building.', 'route.nonPublicData')).toHaveLength(1);
  });

  it('raises nothing when every mention is negated', () => {
    expect(run('No patient data is stored and no patient data is shown.', 'route.nonPublicData')).toEqual([]);
  });
});

// DELIBERATE (E1, QA round 4): the requester's check has no list exception. A true list and a short new clause look the same without a
// verb list, and a missed mention is worse than an extra question, so these three lists now raise a check. They were not quiet at HEAD:
// HEAD raised them too (the comma ended the negation); they were quiet only between the B3 fix and E1.
describe('a list of things that are not used still raises a check (B3 list, deliberate, E1)', () => {
  it.each([
    'No patient data, employee data or student data is stored.',
    'The tool does not use patient data, student data, or financial data.',
    'We do not collect patient data, employee data, or research data.',
  ])('raises: %s', (text) => {
    expect(run(text, 'route.nonPublicData').length).toBeGreaterThan(0);
  });

  it('a list with a bracket in it, or headed by "never", also raises', () => {
    expect(run('It will never hold patient data (or employee data).', 'route.nonPublicData').length).toBeGreaterThan(0);
  });

  it('a real mention outside the list is still found (R10 stays)', () => {
    expect(run('No patient data, employee data or student data is stored, and financial data is shown to nurses.', 'route.nonPublicData')).toHaveLength(1);
    expect(run('No patient data is stored in the old report and patient data is shown to nurses in the new one.', 'route.nonPublicData')).toHaveLength(1);
    expect(run('Nurses see patient data, employee data or student data.', 'route.nonPublicData')).toHaveLength(1);
  });
});
