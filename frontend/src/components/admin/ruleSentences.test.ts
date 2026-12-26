import * as seeds from '@intake/shared/definitions/seed/index';
import type { Condition, Definition, Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { joinRule, splitRule, tickedAnswers, toggleAnswer } from './ruleSentences.ts';

const definitions = Object.entries(seeds).filter((e): e is [string, Definition] => typeof e[1] === 'object' && e[1] !== null && 'routing' in e[1]);
const rulesOf = (d: Definition) => d.routing.rules.flatMap((r) => (r.mode === 'computed' && r.when ? [{ domain: r.domain, when: r.when as Condition }] : []));
const byIdOf = (d: Definition) => new Map<string, Question>(d.questions.map((q) => [q.id, q]));

describe('rules as sentences: every published rule in the seed', () => {
  it('has seeds to read', () => {
    expect(definitions.length).toBeGreaterThanOrEqual(4);
  });

  it('is split into conditions and joined again without any change', () => {
    for (const [name, d] of definitions) {
      for (const { domain, when } of rulesOf(d)) {
        const parts = splitRule(when, byIdOf(d));
        expect(
          joinRule(
            when,
            parts.map((p) => p.condition),
          ),
          `${name} ${domain}`,
        ).toEqual(when);
      }
    }
  });

  it('keeps every answer when a tick is taken off and put back', () => {
    let sentences = 0;
    for (const [name, d] of definitions) {
      for (const { domain, when } of rulesOf(d)) {
        splitRule(when, byIdOf(d)).forEach((p) => {
          if (p.kind !== 'sentence') return;
          sentences += 1;
          expect(p.ticks.length, `${name} ${domain}`).toBeGreaterThan(0);
          p.ticks.forEach((t) => {
            // The last answer taken off and ticked again gives the rule back exactly. Any other one gives it back with the same answers.
            const last = t.answers.at(-1)!;
            const off = toggleAnswer(p.condition, t.leaf, last, false);
            expect(off, `${name} ${domain}`).not.toEqual(p.condition);
            expect(toggleAnswer(off, t.leaf, last, true), `${name} ${domain}`).toEqual(p.condition);
            const first = toggleAnswer(toggleAnswer(p.condition, t.leaf, t.answers[0]!, false), t.leaf, t.answers[0]!, true);
            expect([...tickedAnswers(first, t.leaf)].sort()).toEqual([...t.answers].sort());
          });
        });
      }
    }
    expect(sentences).toBeGreaterThan(10);
  });

  it('calls a condition a sentence only when its tests tick answers or ask whether something is answered', () => {
    let complex = 0;
    for (const [name, d] of definitions) {
      const byId = byIdOf(d);
      for (const { domain, when } of rulesOf(d)) {
        for (const p of splitRule(when, byId)) {
          if (p.kind === 'sentence') {
            // a sentence has only tests that tick answers or ask whether something is answered, each on a question that is there
            expect(JSON.stringify(p.condition).match(/"(not|any|const|gt|gte|lt|lte|eq|isTrue)"/), `${name} ${domain}`).toBeNull();
          } else complex += 1;
        }
      }
    }
    expect(complex).toBeGreaterThan(0);
  });

  it('shows every other condition in the full builder, and says when the builder would change it', () => {
    let builder = 0;
    for (const [name, d] of definitions) {
      for (const { domain, when } of rulesOf(d)) {
        for (const p of splitRule(when, byIdOf(d))) {
          if (p.kind === 'builder') builder += 1;
          // The builder keeps the meaning of what it shows (a test's own label is the one thing it drops).
          if (p.kind === 'builder') expect(p.lossless, `${name} ${domain}: ${JSON.stringify(p.condition).slice(0, 120)}`).toBe(true);
        }
      }
    }
    expect(builder).toBeGreaterThan(0);
  });

  it('reads the answers of one test in order', () => {
    const q = {
      id: 'q',
      label: 'Q',
      type: 'singleChoice',
      options: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
    } as unknown as Question;
    const c: Condition = { in: [{ answer: 'q' }, ['b', 'a']] };
    expect(tickedAnswers(c, 0)).toEqual(['b', 'a']);
    expect(toggleAnswer(c, 0, 'a', false)).toEqual({ in: [{ answer: 'q' }, ['b']] });
    expect(toggleAnswer({ in: [{ answer: 'q' }, ['b']] }, 0, 'a', true)).toEqual({ in: [{ answer: 'q' }, ['b', 'a']] });
    void q;
  });
});
