// D3 (QA ai-routing-adds): a routed domain's reason names only the conditions that held, each with its question and the answer given.
// Written by hand from the questionnaire; the rule data holds the clause wording (leaf labels), the engine only picks the held ones.
import { describe, expect, it } from 'vitest';
import type { AnswerValue } from '../../definitions/types.ts';
import { IT_REQUEST_DEFINITION } from '../../definitions/seed/itRequest.ts';
import { computeRouting } from './route.ts';

const BASE: Record<string, AnswerValue> = {
  'route.existingService': 'yes', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'no', 'route.application': 'no',
  'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
};
const reasonOf = (domain: string, change: Record<string, AnswerValue>): string => {
  const r = computeRouting(IT_REQUEST_DEFINITION, { answers: { ...BASE, ...change } }).results.find((x) => x.domain === domain)!;
  expect(r.final, `${domain} routed`).toBe(true);
  return r.reason;
};

describe('routed reasons list only the conditions that held', () => {
  it('Compliance routed by personal information alone does not say the solution may be hosted by the University', () => {
    const r = reasonOf('compliance', { 'route.nonPublicData': 'yes', 'basics.involvesPHI': 'yes', 'route.outsideParty': 'no' });
    expect(r).toContain('"Will it use patient health information or other personal information about people?" was answered Yes');
    expect(r).not.toMatch(/hosted or operated|safety|not entirely within an existing/i);
  });

  it('Compliance routed by hosting names the existing-service answer and the hosting answer, and not personal information or safety', () => {
    const r = reasonOf('compliance', { 'route.existingService': 'no', 'route.universityHosted': 'yes' });
    expect(r).toContain('was answered No');
    expect(r).toContain('hosted or operated by the University');
    expect(r).not.toMatch(/personal information|safety/i);
  });

  it('Compliance routed by safety alone names only safety', () => {
    const r = reasonOf('compliance', { 'route.safety': 'yes' });
    expect(r).toContain('"Could it affect the safety of patients or staff?" was answered Yes');
    expect(r).not.toMatch(/hosted|personal information|existing/i);
  });

  it('Legal routed by safety alone does not mention an agreement or an outside party', () => {
    const r = reasonOf('legal', { 'route.safety': 'unsure' });
    expect(r).toContain('was answered Unsure');
    expect(r).not.toMatch(/agreement|outside party|personal information/i);
  });

  it('Legal routed by an outside party holding personal information names both held conditions and not safety or an agreement', () => {
    const r = reasonOf('legal', { 'route.nonPublicData': 'yes', 'basics.involvesPHI': 'yes', 'route.outsideParty': 'yes' });
    expect(r).toContain('personal information');
    expect(r).toContain('outside party');
    expect(r).not.toMatch(/safety|agreement/i);
  });

  it('Security routed by the existing-service answer does not mention personal information', () => {
    const r = reasonOf('security', { 'route.existingService': 'no', 'route.universityHosted': 'no' });
    expect(r).toContain('was answered No');
    expect(r).not.toMatch(/personal information/i);
  });

  it('Project Management routed by the count names the count and not the effort answer', () => {
    const r = reasonOf('projectManagement', { 'route.newDesign': 'yes', 'route.usesAI': 'yes' });
    expect(r).toMatch(/2 other IT domains are involved/);
    expect(r).not.toMatch(/80 hours/);
  });

  it('Project Management routed by effort alone names the effort answer and not a count', () => {
    const r = reasonOf('projectManagement', { 'route.effort': 'gt80' });
    expect(r).toContain('was answered More than 80 hours');
    expect(r).not.toMatch(/other IT domains/);
  });

  it('every reason is plain: no rule syntax, no fact id, ends as a sentence', () => {
    for (const [domain, change] of [['security', { 'route.existingService': 'no', 'route.universityHosted': 'no' }], ['data', { 'route.nonPublicData': 'yes' }], ['ai', { 'route.usesAI': 'unsure' }], ['architecture', { 'route.newDesign': 'yes' }]] as const) {
      const r = reasonOf(domain, change);
      expect(r).not.toMatch(/\(rule:|routing\.otherDomainsRouted|\(\(/);
      expect(r).toMatch(/\.$/);
    }
  });
});
