import { beforeEach, describe, expect, it } from 'vitest';
import { recordBarAssign, recordStep, resetSteps, takeBarAssign } from './stepRecord.ts';

describe('the command bar assign record', () => {
  beforeEach(resetSteps);
  it('is given once, and only for the bar assign', () => {
    recordBarAssign('r1', 7);
    expect(takeBarAssign('r1')).toBe(7);
    expect(takeBarAssign('r1')).toBeUndefined();
  });
  it('is not touched by the steps a page records itself, so a page never follows a version it did not see', () => {
    recordStep('r1', 9);
    expect(takeBarAssign('r1')).toBeUndefined();
  });
});
