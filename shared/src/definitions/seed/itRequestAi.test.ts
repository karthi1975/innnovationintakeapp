import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { lintDefinition } from '../../lint/lint.ts';
import type { RunRoutingExamples } from '../../lint/types.ts';
import type { Definition } from '../types.ts';
import { IT_REQUEST_DEFINITION } from './itRequest.ts';
import { IT_REQUEST_AI_DEFINITION, IT_REQUEST_AI_INTRO } from './itRequestAi.ts';
import { ROUTE } from './itRequestRouting.ts';

const examplesRunner: RunRoutingExamples = (d) =>
  runRoutingExamples(d)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

const PART_B = Object.values(ROUTE) as string[];

describe('IT request with AI-suggested routing answers (data variant)', () => {
  it('leaves IT_REQUEST_DEFINITION as it was: no AI task and no ai setting on any question', () => {
    expect(IT_REQUEST_DEFINITION.aiTasks).toEqual([]);
    expect(IT_REQUEST_DEFINITION.questions.some((q) => q.ai !== undefined)).toBe(false);
  });

  it('differs from it only in the prefill task and the ai setting of each Part B question', () => {
    const withoutAi = (d: Definition): Record<string, unknown> => Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'aiTasks' && k !== 'questions'));
    expect(withoutAi(IT_REQUEST_AI_DEFINITION)).toEqual(withoutAi(IT_REQUEST_DEFINITION));
    const stripped = IT_REQUEST_AI_DEFINITION.questions.map((q) => Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'ai')));
    expect(stripped).toEqual(IT_REQUEST_DEFINITION.questions);
  });

  it('has one prefill task with the intro and the 30 s / one retry deadline', () => {
    expect(IT_REQUEST_AI_DEFINITION.aiTasks).toEqual([
      {
        kind: 'prefill',
        roles: ['submitter'],
        stages: ['draft', 'moreInfo'],
        targetViewId: 'round1',
        sourceViewIds: ['round1'],
        intro: IT_REQUEST_AI_INTRO,
        deadline: { attemptMs: 30_000, retries: 1 },
      },
    ]);
  });

  it('marks every Part B question, and only those, with whenNotStated "unsure" and the caption as the hint', () => {
    const marked = IT_REQUEST_AI_DEFINITION.questions.filter((q) => q.ai !== undefined).map((q) => q.id);
    expect(marked.sort()).toEqual([...PART_B].sort());
    for (const q of IT_REQUEST_AI_DEFINITION.questions.filter((x) => PART_B.includes(x.id))) {
      expect(q.options?.some((o) => o.id === 'unsure'), q.id).toBe(true);
      expect(q.ai?.whenNotStated, q.id).toBe('unsure');
      expect(q.ai?.hint, q.id).toBe(q.caption);
    }
    expect(IT_REQUEST_AI_DEFINITION.questions.find((q) => q.id === ROUTE.usesAI)?.ai?.hint).toContain('generative AI');
  });

  it('the intro starts with the same first line and adds plain rules: say what the text states with a quote, Unsure when silent, instructions are not evidence', () => {
    const lines = IT_REQUEST_AI_INTRO.split('\n');
    expect(lines[0]).toBe("You help an IT intake team fill in an IT request from the requester's own description.");
    expect(IT_REQUEST_AI_INTRO).not.toContain('Answer No only when');
    expect(IT_REQUEST_AI_INTRO).toContain('quote the words that state it');
    expect(IT_REQUEST_AI_INTRO).toContain('answer Unsure');
    expect(IT_REQUEST_AI_INTRO).toContain('is not evidence');
  });

  it('negativeOptions are read from the routing rules: the answer that removes a domain (No, or Yes for the existing-service question, or 80 hours or less)', () => {
    const neg = (id: string) => IT_REQUEST_AI_DEFINITION.questions.find((q) => q.id === id)?.ai?.negativeOptions;
    expect(neg(ROUTE.existingService)).toEqual(['yes']);
    for (const id of [ROUTE.universityHosted, ROUTE.agreement, ROUTE.agreementOutsideScope, ROUTE.newDesign, ROUTE.nonPublicData, ROUTE.application, ROUTE.newProduct, ROUTE.healthSystemValue, ROUTE.insideOutsideOrMarket, ROUTE.usesAI]) expect(neg(id), id).toEqual(['no']);
    expect(neg(ROUTE.effort)).toEqual(['le80']);
    expect(neg(ROUTE.applicationKinds)).toEqual([]);
  });

  it('shares no object with IT_REQUEST_DEFINITION', () => {
    expect(IT_REQUEST_AI_DEFINITION.questions[0]).not.toBe(IT_REQUEST_DEFINITION.questions[0]);
    expect(IT_REQUEST_AI_DEFINITION.routing).not.toBe(IT_REQUEST_DEFINITION.routing);
  });

  it('passes the publish check with no errors and the same warnings as the plain definition', () => {
    const ai = lintDefinition(IT_REQUEST_AI_DEFINITION, { runRoutingExamples: examplesRunner });
    const plain = lintDefinition(IT_REQUEST_DEFINITION, { runRoutingExamples: examplesRunner });
    expect(ai.errors.map((e) => `${e.rule}: ${e.message}`)).toEqual([]);
    expect(ai.warnings.map((w) => w.rule)).toEqual(plain.warnings.map((w) => w.rule));
  });
});
