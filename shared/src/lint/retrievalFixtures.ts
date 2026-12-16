// Failing fixtures for the retrieval and cue rules (ARCH-ai-assistance section 4.1). Test data only.
import type { Definition, RetrievalCorpusConfig } from '../definitions/types.ts';
import type { LintRuleId } from './index.ts';

export interface RetrievalCase {
  rule: LintRuleId;
  mutate: (d: Definition) => void;
}

const q = (d: Definition, id: string) => d.questions.find((x) => x.id === id)!;

export const corpus = (questionIds: string[]): RetrievalCorpusConfig => ({ id: 'requests', kind: 'requests', questionIds, audience: 'staff' });

export const retrievalCases: RetrievalCase[] = [
  { rule: 'retrieval-question-allowed', mutate: (d) => void (d.retrieval = { corpora: [corpus(['q.name', 'q.cost'])] }) },
  {
    rule: 'retrieval-question-allowed',
    mutate: (d) => {
      q(d, 'q.name').aiExcluded = true;
      d.retrieval = { corpora: [corpus(['q.name'])] };
    },
  },
  { rule: 'outcome-question-valid', mutate: (d) => void (q(d, 'q.cost').decisionOutcome = true) },
  {
    rule: 'outcome-question-valid',
    mutate: (d) => {
      q(d, 'q.kind').decisionOutcome = true;
      q(d, 'q.flag').decisionOutcome = true;
    },
  },
  { rule: 'retrieval-task-not-submitter', mutate: (d) => void (d.aiTasks[0]!.retrieval = { corpusId: 'requests', maxItems: 3 }) },
  { rule: 'ai-task-version-valid', mutate: (d) => void (d.aiTasks[0]!.version = 2) },
  { rule: 'ai-task-insights-valid', mutate: (d) => void (d.aiTasks[0]!.insights = true) },
  { rule: 'cue-suggests-routing', mutate: (d) => void (q(d, 'q.fact').cues = { phrases: ['patient data'], suggests: 'maybe' }) },
  { rule: 'cue-suggests-routing', mutate: (d) => void (q(d, 'q.fact').cues = { phrases: ['patient data'], suggests: 'no' }) },
  {
    rule: 'cue-suggests-routing',
    mutate: (d) => {
      q(d, 'q.fact').cues = { phrases: ['patient data'], suggests: 'yes' };
      const rule = d.routing.rules[0]!;
      if (rule.mode === 'computed') rule.when = { any: [{ isTrue: { answer: 'q.fact' } }, { not: { isTrue: { answer: 'q.fact' } } }] };
    },
  },
  { rule: 'cue-suggests-routing', mutate: (d) => void (q(d, 'q.cost').cues = { phrases: ['dollars spent'], suggests: 'yes' }) },
  { rule: 'cue-phrase-too-short', mutate: (d) => void (q(d, 'q.fact').cues = { phrases: ['patient data', 'patient'], suggests: 'yes' }) },
  { rule: 'cue-phrase-too-short', mutate: (d) => void (q(d, 'q.fact').cues = { phrases: ['of the'], suggests: 'yes' }) },
];
