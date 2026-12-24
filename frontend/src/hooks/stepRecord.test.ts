import { beforeEach, describe, expect, it } from 'vitest';
import { recordStep, resetSteps, stepVersionOf, takeStep } from './stepRecord.ts';
import { submissionService } from '../services/submissionService.ts';
import { FakeWorkspaceApi } from '../test/fakeWorkspaceApi.ts';

beforeEach(resetSteps);

describe('stepRecord', () => {
  it('holds the version of a step until it is taken, once', () => {
    expect(stepVersionOf('a')).toBeUndefined();
    recordStep('a', 4);
    expect(stepVersionOf('a')).toBe(4);
    takeStep('a');
    expect(stepVersionOf('a')).toBeUndefined();
  });

  it('is written where a step\'s answer arrives: the transition call records the version the server answered with', async () => {
    const fake = new FakeWorkspaceApi();
    fake.install();
    try {
      fake.add({ id: 't1', title: 'Portal refresh' });
      const before = fake.records.get('t1')!.version;
      const res = await submissionService.transition('t1', { transitionId: 'startAssessment', expectedVersion: before });
      expect(stepVersionOf('t1')).toBe(before + 1);
      expect(res.submission.version).toBe(before + 1);
    } finally {
      fake.uninstall();
    }
  });
});
