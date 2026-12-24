import { quiet, view } from '@intake/shared/engine/routing/fixture';
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import { describe, expect, it } from 'vitest';
import { joinsWith } from './routingPreview.ts';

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
