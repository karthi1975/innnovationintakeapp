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
});
