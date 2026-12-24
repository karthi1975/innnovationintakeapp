import { quiet, view } from '@intake/shared/engine/routing/fixture';
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import { describe, expect, it } from 'vitest';
import { changeEffect, joinsWith } from './routingPreview.ts';

const row = (domain: string, over: Partial<RoutingDomainRow> = {}): RoutingDomainRow => ({
  domain,
  label: domain,
  mode: 'computed',
  pass: 1,
  computed: 'notRouted',
  computedReason: 'x',
  routed: false,
  reason: 'x',
  missingFacts: [],
  factLabels: [],
  ...over,
});

describe('joinsWith: who joins by the rule when these domains are added (QA B2, the sentence before the send)', () => {
  const rows = ['security', 'compliance', 'legal', 'projectManagement'].map((d) => row(d, d === 'projectManagement' ? { pass: 2 } : {}));

  it('two domains added: Project Management joins (it is added at two or more)', () => {
    expect(joinsWith(view, quiet(), rows, ['security', 'compliance'])).toEqual(['ProjectManagement'.replace('ProjectManagement', 'Project Management')]);
  });

  it('one domain added: nobody joins', () => {
    expect(joinsWith(view, quiet(), rows, ['security'])).toEqual([]);
  });

  it('a domain that is already routed does not count twice', () => {
    const withOne = rows.map((r) => (r.domain === 'security' ? { ...r, routed: true, override: { routed: true, reason: 'y' } } : r));
    expect(joinsWith(view, quiet(), withOne, ['compliance'])).toEqual(['Project Management']);
  });
});

describe('changeEffect: who joins or leaves by the rule when a change is made (QA round 3)', () => {
  const byHand = { routed: true, reason: 'y', by: 'Bea Lin' };
  const rows = [row('security', { routed: true, override: byHand }), row('compliance', { routed: true, override: byHand }), row('legal'), row('projectManagement', { pass: 2, routed: true })];

  it('removing one of two added domains takes Project Management off too', () => {
    expect(changeEffect(view, quiet(), rows, { remove: ['security'] })).toEqual({ joins: [], leaves: ['Project Management'] });
  });

  it('going back to the rule for one of them does the same (the rule says no)', () => {
    expect(changeEffect(view, quiet(), rows, { clear: ['security'] })).toEqual({ joins: [], leaves: ['Project Management'] });
  });

  it('adding a third changes nothing more', () => {
    expect(changeEffect(view, quiet(), rows, { add: ['legal'] })).toEqual({ joins: [], leaves: [] });
  });

  it('taking back a removal can bring Project Management back', () => {
    const removed = rows.map((r) => (r.domain === 'security' ? { ...r, routed: false, override: { routed: false, reason: 'n' } } : r.domain === 'projectManagement' ? { ...r, routed: false } : r));
    expect(changeEffect(view, quiet(), removed, { clear: ['security'] })).toEqual({ joins: [], leaves: [] });
    expect(changeEffect(view, quiet(), removed, { add: ['security', 'legal'] })).toEqual({ joins: ['Project Management'], leaves: [] });
  });
});
