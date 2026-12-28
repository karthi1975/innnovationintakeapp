import { describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import { conflictWords, itemWords } from './itemWords.ts';

const def = {
  questions: [{ id: 'basics.expectedOutcome', label: 'What outcome do you expect?' }, { id: 'q.bare' }],
  sections: [{ id: 's1', title: 'The basics' }],
  views: [{ id: 'v1', title: 'About the idea' }],
  domains: [{ id: 'security', label: 'Security' }],
  routing: { rules: [{ domain: 'security' }], examples: [], derivedFacts: [{ id: 'df1', label: 'Handles patient data' }] },
  workflow: { stages: [{ id: 'triage', label: 'Triage' }], transitions: [] },
  rubrics: [],
  doorRequirements: [{ id: 'sec.q', label: 'Security questions' }],
  documentKinds: [{ id: 'dk', label: 'Security review' }],
  doorProfiles: [{ domain: 'security' }],
  aiTasks: [{ kind: 'domainScore' }],
} as unknown as Definition;

describe('an item in its own words', () => {
  it.each([
    ['question:basics.expectedOutcome', 'the question “What outcome do you expect?”'],
    ['section:s1', 'the section “The basics”'],
    ['view:v1', 'the page “About the idea”'],
    ['routingRule:security', 'the routing rule for Security'],
    ['derivedFact:df1', 'the fact “Handles patient data”'],
    ['stage:triage', 'the stage “Triage”'],
    ['doorRequirement:sec.q', 'the IT domain requirement “Security questions”'],
    ['documentKind:dk', 'the document kind “Security review”'],
    ['doorProfile:security', 'the IT domain profile for Security'],
    ['workflow', 'the workflow'],
  ])('%s is %s', (key, words) => {
    expect(itemWords(def, key)).toBe(words);
  });

  it('a fact or an AI task with no words of its own is said without its code name', () => {
    expect(itemWords(def, 'derivedFact:routedCount')).toBe('a fact worked out from the answers');
    expect(itemWords(def, 'aiTask:domainScore')).toBe('an AI task');
    expect(itemWords(def, 'aiTask:prefill')).not.toMatch(/prefill|domainScore/);
  });

  it('a long label is cut with “…” so that the title stays short', () => {
    const long = { ...def, questions: [{ id: 'q.long', label: 'W'.repeat(120) }] } as unknown as Definition;
    const w = itemWords(long, 'question:q.long');
    expect(w.length).toBeLessThanOrEqual(80);
    expect(w).toMatch(/…”$/);
  });

  it('uses the id only when nothing else names it', () => {
    expect(itemWords(def, 'question:q.bare')).toBe('the question “q.bare”');
    expect(itemWords(def, 'question:gone')).toBe('the question “gone”');
  });
});

describe('the words of a conflict', () => {
  const at = '2026-12-27T20:34:29.266Z';
  const local = new Date(at).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' });
  it('names the person and a normal local time for somebody else', () => {
    const w = conflictWords(`Dana Cho changed question "x" at ${at}, after you opened it. Reload it to see their change, then redo yours.`, undefined);
    expect(w).toBe(`Dana Cho changed it on ${local}, after you opened it.`);
    expect(w).not.toMatch(/T\d\d:/);
  });
  it('says "You changed it in another window" for your own other window, and no sentence twice', () => {
    expect(conflictWords(`You changed question "x" at ${at}, after you opened it.`, 'Dana Cho')).toBe('You changed it in another window.');
  });
  it('leaves words it does not know as they are', () => {
    expect(conflictWords('The form was loaded again after you opened it.', undefined)).toBe('The form was loaded again after you opened it.');
  });
});
