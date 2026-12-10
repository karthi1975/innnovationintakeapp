import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { describe, expect, it } from 'vitest';
import { answersOf, resumePoint } from './resume.ts';

const D = INNOVATION_DEFINITION;

describe('resumePoint (Ease: resume at the first unanswered question)', () => {
  it('starts at the first page when nothing is answered', () => {
    const r = resumePoint(D, 'round1', {});
    expect(r.page).toBe(0);
    expect(r.questionLabel).toBe(D.questions.find((q) => q.id === 'basics.title')?.label);
    expect(r.atCheck).toBe(false);
  });

  it('stops at the first unanswered required question, not the first blank optional one', () => {
    const r = resumePoint(D, 'round1', { 'basics.title': 'T', 'strat.problem': 'P', 'basics.description': 'D' });
    expect(r.page).toBe(3);
    expect(r.questionLabel).toBe(D.questions.find((q) => q.id === 'basics.beneficiaries')?.label);
  });

  it('goes to the check page when every required question is answered', () => {
    const answers = {
      'basics.title': 'T', 'strat.problem': 'P', 'basics.description': 'D', 'basics.beneficiaries': 'B',
      'strat.sponsor': { displayName: 'Maria', mail: 'm@example.org', manual: true as const },
      'basics.usesAI': false, 'basics.involvesPHI': false,
    };
    const r = resumePoint(D, 'round1', answers);
    expect(r.atCheck).toBe(true);
    expect(r.page).toBe(r.total);
  });

  it('counts a question revealed by an answer as a page', () => {
    const base = resumePoint(D, 'round1', {});
    const yes = resumePoint(D, 'round1', { 'basics.usesAI': true });
    expect(yes.total).toBeGreaterThanOrEqual(base.total);
  });
});

describe('answersOf', () => {
  it('turns the submitter view answers into an answer map', () => {
    expect(answersOf({ 'basics.title': { value: 'T' }, 'basics.usesAI': { value: false, provenance: 'x' } })).toEqual({ 'basics.title': 'T', 'basics.usesAI': false });
  });
});
