// What the request page can say about why a domain is there, from what the requester was sent: their answers, the routed list and the type's rules.
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { describe, expect, it } from 'vitest';
import { decidersOf } from './requestFacts.ts';

const NO = ['route.existingService', 'route.agreement', 'route.newDesign', 'route.nonPublicData', 'route.application', 'route.newProduct', 'route.usesAI', 'route.safety'];
const answers = Object.fromEntries([...NO.map((q) => [q, { value: q === 'route.existingService' ? 'yes' : 'no' }]), ['route.effort', { value: 'le80' }]]);

describe("why a domain is routed, read from the requester's page", () => {
  it('Project Management brought in because two other domains were added (by AI, or by a person) names those domains, though every answer was No', () => {
    const routing = [
      { domain: 'security', label: 'Security', routed: true, reason: '', addedByAi: true as const },
      { domain: 'legal', label: 'Legal', routed: true, reason: 'Needed.', byDecision: true as const },
      { domain: 'projectManagement', label: 'Project Management', routed: true, reason: '' },
    ];
    const pm = decidersOf({ answers, routing } as never, IT_REQUEST_DEFINITION).find((d) => d.domain === 'projectManagement');
    expect(pm?.by).toBe('rule');
    expect(pm?.byCount?.domains.map((d) => d.label).sort()).toEqual(['Legal', 'Security']);
  });

  it('with only one other domain added, Project Management is not routed by the count, and the page does not invent it', () => {
    const routing = [
      { domain: 'security', label: 'Security', routed: true, reason: '', addedByAi: true as const },
      { domain: 'projectManagement', label: 'Project Management', routed: true, reason: '' },
    ];
    const pm = decidersOf({ answers, routing } as never, IT_REQUEST_DEFINITION).find((d) => d.domain === 'projectManagement');
    expect(pm).toBeUndefined();
  });

  // existingService no and universityHosted yes: the rules ask Security and Compliance, which brings in Project Management.
  const hosted = { ...answers, 'route.existingService': { value: 'no' }, 'route.universityHosted': { value: 'yes' } };
  const pmOf = (a: object, routing: object[]) => decidersOf({ answers: a, routing } as never, IT_REQUEST_DEFINITION).find((d) => d.domain === 'projectManagement');
  const row = (domain: string, label: string, routed: boolean, flag: object = {}) => ({ domain, label, routed, reason: '', ...flag });

  it('a domain a person removed is not counted, and not named: Security removed and Legal added makes two other domains, Compliance and Legal', () => {
    const pm = pmOf(hosted, [
      row('security', 'Security', false),
      row('compliance', 'Compliance', true),
      row('legal', 'Legal', true, { byDecision: true }),
      row('projectManagement', 'Project Management', true),
    ]);
    expect(pm?.by).toBe('rule');
    expect(pm?.byCount?.domains.map((d) => d.label).sort()).toEqual(['Compliance', 'Legal']);
  });

  it('with the effort answer over 80 hours and Security removed, Project Management is there for the effort answer alone, with no count', () => {
    const pm = pmOf({ ...hosted, 'route.effort': { value: 'gt80' } }, [
      row('security', 'Security', false),
      row('compliance', 'Compliance', true),
      row('projectManagement', 'Project Management', true),
    ]);
    expect(pm?.by).toBe('rule');
    expect(pm?.answers.length).toBeGreaterThan(0);
    expect(pm?.byCount).toBeUndefined();
  });

  it('a domain removed and then added again counts once, as an added domain', () => {
    const pm = pmOf(hosted, [
      row('security', 'Security', true, { byDecision: true }),
      row('compliance', 'Compliance', true),
      row('legal', 'Legal', true, { byDecision: true }),
      row('projectManagement', 'Project Management', true),
    ]);
    expect(pm?.byCount?.domains.map((d) => d.label).sort()).toEqual(['Compliance', 'Legal', 'Security']);
  });
});
