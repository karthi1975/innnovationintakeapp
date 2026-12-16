import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { Definition, RetrievalCorpusConfig } from '@intake/shared/definitions/types';
import { tokenize } from '@intake/shared/engine/text/index';
import { indexText, termCounts, MAX_TERMS } from './indexText.ts';

const corpus = (questionIds: string[]): RetrievalCorpusConfig => ({ id: 'requests', kind: 'requests', questionIds, audience: 'staff' });
const FULL = ['basics.title', 'strat.problem', 'basics.ideaNarrative', 'basics.beneficiaries', 'basics.expectedOutcome'];
const answers = {
  'basics.title': 'Badge printers for urgent care',
  'strat.problem': 'Visitors wait in line for a badge.',
  'basics.ideaNarrative': 'We want printers at the desk.',
  'basics.beneficiaries': 'Visitors and front desk staff.',
  'basics.expectedOutcome': 'A badge in under a minute.',
  'strat.sponsor': 'Sponsor Person Example',
  'basics.neededBy': '2027-01-01',
  'route.usesAI': 'yes',
};

describe('indexText on the IT request definition with a retrieval block', () => {
  const def: Definition = { ...IT_REQUEST_DEFINITION, retrieval: { corpora: [corpus(FULL)] } };

  it('includes the answers of the listed text questions, one line each, and never the question labels', () => {
    const { text, title } = indexText(def, def.retrieval!.corpora[0]!, answers);
    expect(text).toContain('Badge printers for urgent care');
    expect(text).toContain('Visitors wait in line for a badge.');
    for (const id of FULL) expect(text).not.toContain(def.questions.find((q) => q.id === id)!.label);
    const answerStems = new Set(tokenize(text));
    const labelOnly = FULL.flatMap((id) => tokenize(def.questions.find((q) => q.id === id)!.label)).filter((t) => !answerStems.has(t));
    expect(labelOnly.length).toBeGreaterThan(3);
    const terms = Object.keys(termCounts({ text, title }).terms);
    for (const t of labelOnly) expect(terms).not.toContain(t);
    expect(title).toBe('Badge printers for urgent care');
    expect(text.split('\n')).toHaveLength(5);
  });

  it('never includes the sponsor, routing answers or other questions, even when listed or answered', () => {
    const c = corpus([...FULL, 'strat.sponsor', 'route.usesAI']);
    const { text } = indexText(def, c, answers);
    expect(text).not.toContain('Sponsor Person Example');
    expect(text).not.toContain('Business owner');
    expect(text).not.toContain('2027');
    expect(text.split('\n')).toHaveLength(5);
  });

  it('uses only the corpus questionIds', () => {
    const { text } = indexText(def, corpus(['strat.problem']), answers);
    expect(text.split('\n')).toEqual(['Visitors wait in line for a badge.']);
  });

  it('leaves out a person question and an aiExcluded question', () => {
    const questions = def.questions.map((q) => (q.id === 'basics.beneficiaries' ? { ...q, aiExcluded: true as const } : q));
    const person = { ...def.questions.find((q) => q.id === 'basics.title')!, id: 'x.person', type: 'person' as const };
    const d: Definition = { ...def, questions: [...questions, person] };
    const { text } = indexText(d, corpus([...FULL, 'x.person']), { ...answers, 'x.person': 'Some Person' });
    expect(text).not.toContain('front desk staff');
    expect(text).not.toContain('Some Person');
    expect(text.split('\n')).toHaveLength(4);
  });

  it('yields nothing for a documents corpus, and skips unanswered questions', () => {
    expect(indexText(def, { kind: 'documents' }, answers)).toEqual({ text: '', title: '' });
    expect(indexText(def, corpus(FULL), {}).text).toBe('');
  });

  it('cuts at 20,000 characters on a whole line', () => {
    const big = { ...answers, 'strat.problem': 'word '.repeat(5000), 'basics.ideaNarrative': 'late line' };
    const { text } = indexText(def, corpus(FULL), big);
    expect(text.length).toBeLessThanOrEqual(20000);
    expect(text).not.toContain('late line');
  });
});

describe('termCounts', () => {
  it('counts the title twice and the length with it', () => {
    const t = termCounts({ text: 'Name: badge printers\nProblem: long queue', title: 'badge printers' });
    expect(t.terms['badge']).toBe(2);
    expect(t.terms['queue']).toBe(1);
    expect(t.length).toBe(Object.values(t.terms).reduce((a, b) => a + b, 0));
  });

  it('caps the terms and keeps the most frequent', () => {
    const words = Array.from({ length: 500 }, (_, i) => `term${String(i).padStart(3, '0')}`);
    const t = termCounts({ text: `${words.join(' ')} common common common`, title: '' });
    expect(Object.keys(t.terms)).toHaveLength(MAX_TERMS);
    expect(t.terms['common']).toBe(3);
  });
});
