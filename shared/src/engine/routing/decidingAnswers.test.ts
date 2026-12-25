// S1 (ARCH-all-screens ADR-S3): which answers made each routed domain necessary, worked out from the definition and the answers alone.
import { describe, expect, it } from 'vitest';
import type { AnswerValue, Definition, DomainId } from '../../definitions/types.ts';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, IT_REQUEST_DEFINITION } from '../../definitions/seed/index.ts';
import { decidingAnswers } from './decidingAnswers.ts';
import { quiet, view } from './fixture.ts';
import { computeRouting } from './route.ts';

const of = (rows: ReturnType<typeof decidingAnswers>, domain: string) => rows.find((r) => r.domain === domain);

describe('decidingAnswers on the nine-domain fixture', () => {
  it('names the answer that made a computed domain necessary, with its question and the answer as the person would read it', () => {
    const rows = decidingAnswers(view, { ...quiet(), 'fact.usesAI': true });
    expect(rows.map((r) => r.domain)).toEqual(['ai']);
    expect(of(rows, 'ai')).toMatchObject({ by: 'rule', label: 'Ai', answers: [{ questionId: 'fact.usesAI', label: 'Is AI anticipated?', answer: 'Yes' }] });
  });

  it('names every answer that held when several did, once each', () => {
    const rows = decidingAnswers(view, { ...quiet(), 'fact.existingServiceScope': false, 'fact.selfHosted': true });
    expect(of(rows, 'compliance')?.answers.map((a) => [a.questionId, a.answer])).toEqual([
      ['fact.existingServiceScope', 'No'],
      ['fact.selfHosted', 'Yes'],
    ]);
    expect(of(rows, 'security')?.answers.map((a) => a.questionId)).toEqual(['fact.existingServiceScope']);
  });

  it('leaves out a domain the rules did not route, and one that is undecided or unanswered', () => {
    expect(decidingAnswers(view, quiet())).toEqual([]);
    expect(decidingAnswers(view, {})).toEqual([]);
    expect(of(decidingAnswers(view, { 'fact.usesAI': true }), 'security')).toBeUndefined();
  });

  it('explains Project Management by count, naming the two other domains and no answer', () => {
    const rows = decidingAnswers(view, { ...quiet(), 'fact.usesAI': true, 'fact.existingServiceScope': false });
    const pm = of(rows, 'projectManagement')!;
    expect(pm.by).toBe('rule');
    expect(pm.answers).toEqual([]);
    expect(pm.byCount?.domains.map((d) => d.domain)).toEqual(['security', 'ai']);
    expect(pm.byCount?.domains.map((d) => d.label)).toEqual(['Security', 'Ai']);
  });

  it('explains Project Management by its own answer when the count is not what routed it', () => {
    const pm = of(decidingAnswers(view, { ...quiet(), 'fact.estimatedHours': 90 }), 'projectManagement')!;
    expect(pm.answers).toEqual([{ questionId: 'fact.estimatedHours', label: 'Estimated hours of work', answer: '90' }]);
    expect(pm.byCount).toBeUndefined();
  });

  it('does not explain a domain added by a person or by AI with a rule', () => {
    const decisions = {
      manualDecisions: { innovation: { routed: true, reason: 'Looks new.' } },
      overrides: { legal: { routed: true, reason: 'Needed.' }, data: { routed: true, reason: 'AI.', source: 'ai' as const } },
    };
    const rows = decidingAnswers(view, quiet(), decisions);
    expect(rows.filter((r) => r.domain !== 'projectManagement').map((r) => [r.domain, r.by, r.answers.length, r.byCount])).toEqual([
      ['legal', 'person', 0, undefined],
      ['data', 'ai', 0, undefined],
      ['innovation', 'person', 0, undefined],
    ]);
    // Three domains were added by hand, and the count still routes Project Management by its rule: it names those three.
    expect(of(rows, 'projectManagement')).toMatchObject({ by: 'rule', answers: [] });
    expect(of(rows, 'projectManagement')?.byCount?.domains.map((d) => d.domain)).toEqual(['legal', 'data', 'innovation']);
  });

  it('a hand decision to leave a domain out hides a rule that would have routed it', () => {
    const rows = decidingAnswers(view, { ...quiet(), 'fact.usesAI': true }, { overrides: { ai: { routed: false, reason: 'No.' } } });
    expect(rows).toEqual([]);
  });

  it('prints an option by its label, and does not name a question the definition does not know', () => {
    const def = {
      ...view,
      questions: [
        {
          id: 'q.host',
          label: 'Where is it hosted?',
          options: [
            { id: 'uni', label: 'By the University' },
            { id: 'out', label: 'Outside' },
          ],
        },
      ],
      routing: { ...view.routing, rules: view.routing.rules.filter((r) => r.domain === 'security').map((r) => ({ ...r, when: { eq: [{ answer: 'q.host' }, 'out'] } as never })) },
    };
    expect(decidingAnswers(def, { 'q.host': 'out' })[0]?.answers).toEqual([{ questionId: 'q.host', label: 'Where is it hosted?', answer: 'Outside' }]);
    const unknown = { ...def, questions: [] };
    expect(decidingAnswers(unknown, { 'q.host': 'out' })[0]?.answers).toEqual([]);
  });

  it('works on a form version from before today: no workflow, no options, no short labels', () => {
    const old = { domains: view.domains, questions: view.questions, routing: view.routing };
    expect(of(decidingAnswers(old, { ...quiet(), 'fact.usesAI': true }), 'ai')?.answers).toHaveLength(1);
  });
});

const asDecisions = (m: Record<DomainId, boolean> | undefined) => Object.fromEntries(Object.entries(m ?? {}).map(([k, routed]) => [k, { routed, reason: 'example' }]));

describe('every stored routing example', () => {
  const defs: Definition[] = [IT_REQUEST_DEFINITION, INNOVATION_DEFINITION, ...DOMAIN_TYPE_DEFINITIONS].filter((d) => d.routing.examples.length > 0);
  it('has examples to run', () => expect(defs.length).toBeGreaterThan(0));

  for (const def of defs) {
    it(`${def.typeId}: names an answer (or the count) for each domain a rule routed, and none for one added by hand`, () => {
      for (const ex of def.routing.examples) {
        const input = { manualDecisions: asDecisions(ex.manualDecisions), overrides: asDecisions(ex.overrides) };
        const answers = ex.answers as Record<string, AnswerValue>;
        const routed = computeRouting(def, { answers, ...input }).routedDomains;
        const rows = decidingAnswers(def, answers, input);
        expect(rows.map((r) => r.domain).sort(), `${ex.id}: the domains explained are the domains routed`).toEqual([...routed].sort());
        for (const row of rows) {
          const byHand = ex.overrides?.[row.domain] !== undefined || ex.manualDecisions?.[row.domain] !== undefined;
          if (byHand) {
            expect(row.by, `${ex.id}/${row.domain}`).toBe('person');
            expect(row.answers, `${ex.id}/${row.domain}`).toEqual([]);
            expect(row.byCount, `${ex.id}/${row.domain}`).toBeUndefined();
          } else {
            expect(row.by).toBe('rule');
            expect(row.answers.length + (row.byCount?.domains.length ?? 0), `${ex.id}/${row.domain} names something`).toBeGreaterThan(0);
            for (const a of row.answers) expect(a.answer, `${ex.id}/${row.domain}/${a.questionId}`).not.toBe('');
          }
        }
      }
    });
  }
});

describe('decidingAnswers on the IT request type: a rule that routed a domain is read as a rule', () => {
  const BASE_IT: Record<string, AnswerValue> = {
    'route.existingService': 'yes',
    'route.agreement': 'no',
    'route.newDesign': 'no',
    'route.nonPublicData': 'no',
    'route.application': 'no',
    'route.newProduct': 'no',
    'route.usesAI': 'no',
    'route.safety': 'no',
    'route.effort': 'le80',
  };
  it('Project Management brought in by the count of other IT domains is a rule, with the other domains named', () => {
    const rows = decidingAnswers(IT_REQUEST_DEFINITION, { ...BASE_IT, 'route.existingService': 'no', 'route.universityHosted': 'yes' });
    const pm = rows.find((r) => r.domain === 'projectManagement');
    expect(pm?.by).toBe('rule');
    expect(pm?.byCount?.domains.map((d) => d.domain).sort()).toEqual(['compliance', 'security']);
  });
  it('Project Management brought in by the effort answer alone is a rule that says the answer', () => {
    const pm = decidingAnswers(IT_REQUEST_DEFINITION, { ...BASE_IT, 'route.effort': 'gt80' }).find((r) => r.domain === 'projectManagement');
    expect(pm?.by).toBe('rule');
    expect(pm?.answers.length).toBeGreaterThan(0);
  });
});
