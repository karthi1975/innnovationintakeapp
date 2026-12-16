import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../engine/routing/examples.ts';
import { IT_REQUEST_DEFINITION } from '../definitions/seed/itRequest.ts';
import type { Definition } from '../definitions/types.ts';
import { lintDefinition } from './lint.ts';
import { minimalDefinition } from './minimalDefinition.ts';
import { corpus, retrievalCases } from './retrievalFixtures.ts';

const lint = (d: Definition) =>
  lintDefinition(d, { runRoutingExamples: (def) => runRoutingExamples(def).filter((o) => !o.passed).map((o) => ({ exampleId: o.id, message: o.diff.join('; ') })) });
const rules = (d: Definition) => {
  const r = lint(d);
  return [...r.errors, ...r.warnings].map((i) => i.rule);
};
const clone = (): Definition => structuredClone(IT_REQUEST_DEFINITION);

const IT_TEXT = ['basics.title', 'strat.problem', 'basics.ideaNarrative', 'basics.beneficiaries', 'basics.expectedOutcome'];

describe('retrieval lint rules', () => {
  it.each(retrievalCases.map((c, i) => [`${c.rule} #${i}`, c] as const))('%s fires exactly its rule', (_n, c) => {
    const d = minimalDefinition();
    c.mutate(d);
    const result = lint(d);
    const all = [...result.errors, ...result.warnings];
    expect([...new Set(all.map((i) => i.rule))]).toEqual([c.rule]);
    expect(all[0]!.message.length).toBeGreaterThan(10);
    expect(all[0]!.path).not.toBe('');
  });

  it('passes a valid corpus, staff task and cue on the minimal definition', () => {
    const d = minimalDefinition();
    d.retrieval = { corpora: [corpus(['q.name', 'q.detail'])] };
    d.aiTasks.push({ kind: 'committeeSummary', roles: ['ba'], stages: ['review'], sourceViewIds: ['v1'], retrieval: { corpusId: 'requests', maxItems: 3 } });
    d.questions.find((x) => x.id === 'q.fact')!.cues = { phrases: ['patient data'], suggests: 'yes' };
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('flags a single-word cue phrase and passes a two-word one', () => {
    const d = minimalDefinition();
    d.questions.find((x) => x.id === 'q.fact')!.cues = { phrases: ['patient data', 'patient'], suggests: 'yes' };
    const r = lint(d);
    expect(r.errors.map((e) => e.rule)).toEqual(['cue-phrase-too-short']);
    expect(r.errors[0]!.path).toBe(`questions[${d.questions.findIndex((x) => x.id === 'q.fact')}].cues.phrases[1]`);
    d.questions.find((x) => x.id === 'q.fact')!.cues = { phrases: ['patient data'], suggests: 'yes' };
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('passes the IT request definition with its decision outcome marker', () => {
    expect(clone().questions.some((x) => x.decisionOutcome === true)).toBe(true);
    expect(rules(clone())).not.toContain('outcome-question-valid');
  });

  it('passes the IT request definition as it is, with no retrieval errors', () => {
    const retrievalRules = (d: Definition) => lint(d).errors.filter((e) => e.rule.startsWith('retrieval') || e.rule === 'cue-suggests-routing').map((e) => e.rule);
    expect(retrievalRules(clone())).toEqual([]);
    expect(lint(clone()).errors).toEqual([]);
    expect(rules(clone())).not.toContain('retrieval-question-allowed');
  });

  it('passes a copy of the IT request definition with the retrieval block removed', () => {
    const d = clone();
    delete d.retrieval;
    expect(d.retrieval).toBeUndefined();
    expect(lint(d).errors).toEqual([]);
    expect(rules(d)).not.toContain('retrieval-question-allowed');
  });

  it('passes the IT request definition with a retrieval block, a staff task and cues', () => {
    const d = clone();
    const before = rules(d);
    d.retrieval = { corpora: [corpus(IT_TEXT)] };
    d.aiTasks.push({ kind: 'committeeSummary', roles: ['ba'], stages: ['governance'], sourceViewIds: ['round1'], retrieval: { corpusId: 'requests', maxItems: 3 } });
    for (const id of ['route.agreement', 'route.nonPublicData', 'route.usesAI']) {
      d.questions.find((x) => x.id === id)!.cues = { phrases: ['example phrase'], suggests: 'yes' };
    }
    expect(rules(d)).toEqual(before);
    expect(lint(d).errors).toEqual([]);
  });

  it('fails when the corpus lists strat.sponsor (the approved-sponsor question)', () => {
    const d = clone();
    d.retrieval = { corpora: [corpus([...IT_TEXT, 'strat.sponsor'])] };
    const issue = lint(d).errors.find((e) => e.rule === 'retrieval-question-allowed');
    expect(issue?.path).toBe('retrieval.corpora[0].questionIds[5]');
    expect(issue?.message).toContain('strat.sponsor');
  });

  it('fails a submitter task with retrieval on the IT definition', () => {
    const d = clone();
    d.aiTasks.push({ kind: 'prefill', roles: ['submitter'], stages: ['draft'], sourceViewIds: ['round1'], retrieval: { corpusId: 'requests', maxItems: 3 } });
    expect(lint(d).errors.map((e) => e.rule)).toContain('retrieval-task-not-submitter');
  });

  it('fails a cue that suggests an answer that does not route (IT: route.usesAI suggests "no")', () => {
    const d = clone();
    d.questions.find((x) => x.id === 'route.usesAI')!.cues = { phrases: ['machine learning'], suggests: 'no' };
    expect(lint(d).errors.map((e) => e.rule)).toContain('cue-suggests-routing');
  });

  it('reports an unknown corpus question with the existing unknown-question rule', () => {
    const d = minimalDefinition();
    d.retrieval = { corpora: [corpus(['q.ghost'])] };
    expect(rules(d)).toEqual(['unknown-question']);
  });
});

describe('ai-task-version-valid', () => {
  it('accepts version 2 on a doorDraft task and refuses it on any other task', () => {
    const ok = clone();
    ok.aiTasks.push({ kind: 'doorDraft', roles: ['ba'], stages: ['domainReview'], sourceViewIds: [], targetViewId: 'door.security', domains: ['security'], version: 2 });
    expect(lint(ok).errors.map((e) => e.rule)).not.toContain('ai-task-version-valid');
    const bad = clone();
    bad.aiTasks.push({ kind: 'prefill', roles: ['ba'], stages: ['draft'], sourceViewIds: ['round1'], version: 2 });
    expect(lint(bad).errors.map((e) => e.rule)).toContain('ai-task-version-valid');
  });
});

describe('ai-task-insights-valid', () => {
  it('accepts insights on a committeeSummary task and refuses it on any other task', () => {
    const ok = clone();
    ok.aiTasks.push({ kind: 'committeeSummary', roles: ['ba'], stages: ['governance'], sourceViewIds: ['round1'], insights: true });
    expect(lint(ok).errors.map((e) => e.rule)).not.toContain('ai-task-insights-valid');
    const bad = clone();
    bad.aiTasks.push({ kind: 'prefill', roles: ['ba'], stages: ['draft'], sourceViewIds: ['round1'], insights: true });
    expect(lint(bad).errors.map((e) => e.rule)).toContain('ai-task-insights-valid');
  });
});
