import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { lintDefinition } from '../../lint/lint.ts';
import type { RunRoutingExamples } from '../../lint/types.ts';
import { IT_REQUEST_DEFINITION } from './itRequest.ts';
import { itRequestVariant, IT_REQUEST_ROUTING_ADDS_TASK, withRoutingAdds } from './itRequestAi.ts';

const examplesRunner: RunRoutingExamples = (d) =>
  runRoutingExamples(d)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

const lint = (d: Parameters<typeof lintDefinition>[0]) => lintDefinition(d, { runRoutingExamples: examplesRunner });

// ARCH-ai-routing-adds 3.1: every criterion and the domains it routes.
const TABLE: Record<string, string[]> = {
  'security.notExistingService': ['security'],
  'security.networkedDevice': ['security'],
  'compliance.universityHosted': ['compliance'],
  'legal.agreement': ['legal'],
  'architecture.newDesign': ['architecture'],
  'data.nonPublicData': ['data'],
  'applications.application': ['applications'],
  'innovation.newProduct': ['innovation'],
  'ai.usesAI': ['ai'],
  'personal.data': ['data', 'security', 'compliance'],
  'personal.outsideParty': ['data', 'security', 'compliance', 'legal'],
  'safety.risk': ['compliance', 'legal'],
};

describe('IT request with the routing-adds task', () => {
  const def = withRoutingAdds(IT_REQUEST_DEFINITION);

  it('leaves the base definition without criteria or task', () => {
    expect(IT_REQUEST_DEFINITION.routing.criteria).toBeUndefined();
    expect(IT_REQUEST_DEFINITION.aiTasks).toEqual([]);
    expect(itRequestVariant({}).aiTasks).toEqual([]);
    expect(itRequestVariant({ routingAdds: false }).routing.criteria).toBeUndefined();
  });

  it('has the criteria of the ARCH table, each with its domains, in order', () => {
    expect(Object.fromEntries((def.routing.criteria ?? []).map((c) => [c.id, c.domains]))).toEqual(TABLE);
    expect((def.routing.criteria ?? []).map((c) => c.id)).toEqual(Object.keys(TABLE));
  });

  it('keeps every text plain and short, and marks only the existing-service criterion as negation evidence', () => {
    for (const c of def.routing.criteria ?? []) {
      expect(c.text.length, c.id).toBeGreaterThan(0);
      expect(c.text.length, c.id).toBeLessThanOrEqual(240);
      expect(c.negationIsEvidence === true, c.id).toBe(c.id === 'security.notExistingService');
    }
  });

  it('requires personal.data for personal.outsideParty and nothing else', () => {
    const requires = Object.fromEntries((def.routing.criteria ?? []).filter((c) => c.requires !== undefined).map((c) => [c.id, c.requires]));
    expect(requires).toEqual({ 'personal.outsideParty': ['personal.data'] });
  });

  it('says in its text that a vendor, licence or agreement alone is not the outside-party criterion, and the information must be about people', () => {
    const t = (def.routing.criteria ?? []).find((c) => c.id === 'personal.outsideParty')!.text;
    expect(t).toMatch(/vendor, licen[cs]e or agreement alone/i);
    expect(t).toMatch(/about people/i);
  });

  it('describes the networked device as new physical equipment, and software on existing devices as not it', () => {
    const t = (def.routing.criteria ?? []).find((c) => c.id === 'security.networkedDevice')!.text;
    expect(t).toMatch(/physical device or piece of equipment/i);
    expect(t).toMatch(/software or an app installed on existing phones or computers is not this/i);
  });

  it('says the application criterion needs a program or system to be built, bought, installed, changed or connected, and that manual work, a spreadsheet or a hoped-for benefit is not this (D4)', () => {
    const t = (def.routing.criteria ?? []).find((c) => c.id === 'applications.application')!.text;
    expect(t).toMatch(/building, buying, installing, changing or connecting a program or system/i);
    expect(t).toMatch(/manual work/i);
    expect(t).toMatch(/spreadsheet already in use/i);
    expect(t).toMatch(/hoped-for benefit is not this/i);
  });

  it('gives every criterion a plain short form of at most 90 characters, the text people read (D6)', () => {
    for (const c of def.routing.criteria ?? []) {
      expect(c.short, c.id).toBeDefined();
      expect(c.short!.length, c.id).toBeGreaterThan(0);
      expect(c.short!.length, c.id).toBeLessThanOrEqual(90);
      expect(c.short, c.id).not.toBe(c.text);
      expect(c.short, `${c.id} short form has no examples list`).not.toMatch(/examples?:/i);
    }
  });

  it('never routes Project Management by a criterion', () => {
    expect((def.routing.criteria ?? []).some((c) => c.domains.includes('projectManagement'))).toBe(false);
  });

  it('carries the task with the ARCH config', () => {
    expect(def.aiTasks).toEqual([
      {
        kind: 'routingAdds',
        roles: [],
        stages: ['triage', 'domainReview'],
        sourceViewIds: ['round1'],
        runAfter: ['submit', 'respondInfo'],
        maxItems: 2,
        deadline: { attemptMs: 30_000, retries: 1 },
      },
    ]);
    expect(IT_REQUEST_ROUTING_ADDS_TASK.modelSetting).toBeUndefined();
  });

  it('differs from the base only in the criteria and the task', () => {
    const { criteria, ...routing } = def.routing;
    expect(criteria).toBeDefined();
    expect({ ...def, routing, aiTasks: [] }).toEqual(IT_REQUEST_DEFINITION);
  });

  it('lints clean, and so does every allowed combination of layers', () => {
    expect(lint(def).errors.map((e) => `${e.rule}: ${e.message}`)).toEqual([]);
    for (let mask = 0; mask < 32; mask++) {
      const o = { routingAdds: true, checksAi: (mask & 1) !== 0, brief: (mask & 2) !== 0, insights: (mask & 4) !== 0, ai: (mask & 8) !== 0 };
      if (mask & 16) o.routingAdds = false;
      if (o.ai && o.checksAi) continue;
      if (o.ai && o.routingAdds) continue;
      const v = itRequestVariant(o);
      expect(lint(v).errors.map((e) => `${mask}: ${e.rule}: ${e.message}`)).toEqual([]);
      expect(v.aiTasks.some((t) => t.kind === 'routingAdds')).toBe(o.routingAdds);
    }
  });

  it('refuses the suggested-answers variant together with the routing-adds variant', () => {
    expect(() => itRequestVariant({ ai: true, routingAdds: true })).toThrow('cannot be combined');
  });
});
