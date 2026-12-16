import { describe, expect, it } from 'vitest';
import type { Condition, RoutingDefinition } from '../../definitions/types.ts';
import { computeRouting } from './route.ts';
import { triggerKind } from './reasons.ts';
import type { RoutingDefinitionView } from './types.ts';

const opts = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
  { id: 'unsure', label: 'Unsure' },
];
const inSet = (id: string): Condition => ({ in: [{ answer: id }, ['yes', 'unsure']] });

const routing: RoutingDefinition = {
  derivedFacts: [{ id: 'routing.otherDomainsRouted', kind: 'countRoutedDomains', pass: 1 }],
  examples: [],
  rules: [
    { domain: 'ai', mode: 'computed', pass: 1, when: inSet('q.ai'), reason: 'AI is involved.', reasonNotRouted: 'No AI.', source: 't' },
    { domain: 'data', mode: 'computed', pass: 1, when: inSet('q.data'), reason: 'Data is involved.', reasonNotRouted: 'No data.', source: 't' },
    {
      domain: 'pm', mode: 'computed', pass: 2,
      when: { gte: [{ fact: 'routing.otherDomainsRouted' }, 2] },
      reason: 'More than one domain.', reasonNotRouted: 'Fewer.', source: 't',
    },
  ],
};
const view: RoutingDefinitionView = {
  domains: [{ id: 'ai', label: 'AI' }, { id: 'data', label: 'Data' }, { id: 'pm', label: 'PM' }],
  questions: [
    { id: 'q.ai', label: 'Will it use AI?', options: opts },
    { id: 'q.data', label: 'Will it use new data?', options: opts },
  ],
  routing,
};
const run = (answers: Record<string, string>, extra = {}) => computeRouting(view, { answers, ...extra });
const get = (r: ReturnType<typeof run>, d: string) => r.results.find((x) => x.domain === d)!;

describe('reasons name labels', () => {
  it('shows the option label and question label, never the option id', () => {
    const r = get(run({ 'q.ai': 'unsure', 'q.data': 'no' }), 'ai');
    expect(r.computed).toBe('routed');
    expect(r.reason).toContain('Unsure');
    expect(r.reason).toContain('Will it use AI?');
    expect(r.reason).not.toMatch(/\bunsure\b/);
    expect(r.reason).not.toMatch(/\byes\b/);
  });
  it('override and decision text carry no "BA"', () => {
    const r = get(run({ 'q.ai': 'no', 'q.data': 'no' }, { overrides: { ai: { routed: true, reason: 'Because.' } } }), 'ai');
    expect(r.finalReason).not.toContain('BA');
    expect(r.finalReason).toContain('Because.');
  });
});

describe('triggerKind', () => {
  it('toCheck when every true leaf is unsure', () => {
    expect(triggerKind(get(run({ 'q.ai': 'unsure', 'q.data': 'no' }), 'ai'))).toBe('toCheck');
  });
  it('needed when any true leaf is not unsure', () => {
    expect(triggerKind(get(run({ 'q.ai': 'yes', 'q.data': 'no' }), 'ai'))).toBe('needed');
  });
  it('alsoNeeded for PM routed by count', () => {
    const r = run({ 'q.ai': 'yes', 'q.data': 'unsure' });
    expect(get(r, 'pm').computed).toBe('routed');
    expect(triggerKind(get(r, 'pm'))).toBe('alsoNeeded');
  });
  it('undefined when not routed by the rule', () => {
    expect(triggerKind(get(run({ 'q.ai': 'no', 'q.data': 'no' }), 'ai'))).toBeUndefined();
  });
});

describe('multi-select answered leaves', () => {
  const kindOpts = [
    { id: 'newApp', label: 'New application' },
    { id: 'integration', label: 'Integration between systems' },
    { id: 'unsure', label: 'Unsure' },
  ];
  const mview: RoutingDefinitionView = {
    domains: [{ id: 'apps', label: 'Applications' }],
    questions: [
      { id: 'q.app', label: 'Is there an application?', options: opts },
      { id: 'q.kinds', label: 'Which kinds?', options: kindOpts },
    ],
    routing: {
      derivedFacts: [],
      examples: [],
      rules: [
        {
          domain: 'apps', mode: 'computed', pass: 1,
          when: { all: [inSet('q.app'), { answered: { answer: 'q.kinds' } }] },
          reason: 'App.', reasonNotRouted: 'No app.', source: 't',
        },
      ],
    },
  };
  const go = (app: string, kinds: string[]) =>
    computeRouting(mview, { answers: { 'q.app': app, 'q.kinds': { selected: kinds } } }).results[0]!;

  it('names the selected option labels', () => {
    const r = go('yes', ['newApp', 'integration']);
    expect(r.reason).toContain('"Which kinds?" is New application, Integration between systems');
    expect(r.reason).not.toContain('is answered');
  });
  it('is toCheck when q.app is Unsure and only Unsure is selected', () => {
    expect(triggerKind(go('unsure', ['unsure']))).toBe('toCheck');
  });
  it('is needed when Unsure is selected beside another option', () => {
    expect(triggerKind(go('unsure', ['unsure', 'newApp']))).toBe('needed');
  });
  it('is needed when q.app is Yes and only Unsure is selected', () => {
    expect(triggerKind(go('yes', ['unsure']))).toBe('needed');
  });
});

// QA C-2: a definition whose requester answers route the request words its reasons plainly; every other definition is unchanged.
describe('plain reasons (routingConfirmation none)', () => {
  const plainView: RoutingDefinitionView = { ...view, workflow: { routingConfirmation: 'none' } };
  const both = { 'q.ai': 'yes', 'q.data': 'unsure' };

  it('names the question and the answer label without rule syntax, and keeps the machine trace', () => {
    const r = get(computeRouting(plainView, { answers: both }), 'ai');
    expect(r.reason).toContain('"Will it use AI?" was answered Yes');
    expect(r.reason).not.toMatch(/rule:/);
    expect(r.trace.length).toBeGreaterThan(0);
    expect(r.trace.every((l) => typeof l.op === 'string')).toBe(true);
  });

  it('says how many other domains are involved, with no fact id', () => {
    const r = get(computeRouting(plainView, { answers: both }), 'pm');
    expect(r.reason).toContain('2 other IT domains are involved, and PM is added when 2 or more are');
    expect(r.reason).not.toMatch(/\(\(|adds/);
    expect(r.reason).not.toMatch(/routing\.otherDomainsRouted|rule:/);
  });

  it('leaves every other definition worded as before', () => {
    expect(get(run(both), 'ai').reason).toContain('"Will it use AI?" is Yes (rule: one of Yes, Unsure)');
    expect(get(run(both), 'pm').reason).toContain('(rule: at least 2)');
  });
});
