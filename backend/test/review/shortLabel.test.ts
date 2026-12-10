// The step bar's short label (T21): the admin edit schema takes up to 24 characters, and the seeded form has them.
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { ITEM_SCHEMAS } from '../../src/usecases/admin/itemSchemas.ts';

const base = { id: 'q.demo', sectionId: 's1', label: 'A question', type: 'shortText', groups: [] };

describe('shortLabel on a question', () => {
  it('the edit schema accepts 24 characters and refuses 25 or an empty one', () => {
    const schema = ITEM_SCHEMAS.question;
    expect(schema.safeParse({ ...base, shortLabel: 'x'.repeat(24) }).success).toBe(true);
    expect(schema.safeParse({ ...base, shortLabel: 'x'.repeat(25) }).success).toBe(false);
    expect(schema.safeParse({ ...base, shortLabel: '' }).success).toBe(false);
    expect(schema.safeParse(base).success).toBe(true);
  });

  it('the seeded round 1 questions each have one that fits the step bar', () => {
    const expected: Record<string, string> = {
      'basics.title': 'Title',
      'strat.problem': 'Problem',
      'basics.description': 'Description',
      'basics.beneficiaries': 'Who benefits',
      'strat.sponsor': 'Sponsor',
      'basics.usesAI': 'AI',
      'basics.aiPurpose': 'AI use',
      'basics.involvesPHI': 'Patient information',
      'basics.phiDetail': 'PHI detail',
      'basics.ideaNarrative': 'In your words',
    };
    const round1 = INNOVATION_DEFINITION.views.find((v) => v.id === 'round1')!;
    expect(round1.questionIds).toEqual(Object.keys(expected));
    for (const [id, short] of Object.entries(expected)) {
      expect(INNOVATION_DEFINITION.questions.find((q) => q.id === id)!.shortLabel, id).toBe(short);
      expect(short.length).toBeLessThanOrEqual(24);
    }
  });
});
