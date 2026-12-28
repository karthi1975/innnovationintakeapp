import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, IT_REQUEST_DEFINITION } from '../definitions/seed/index.ts';
import { domainWorkOf } from './domainWork.ts';

describe('whether the IT domains can work on a request, from the stage of its own workflow', () => {
  it.each([INNOVATION_DEFINITION, IT_REQUEST_DEFINITION])('$typeId', (def) => {
    const by = (work: string) => def.workflow.stages.filter((s) => domainWorkOf(s) === work).map((s) => s.id);
    expect(by('open')).toEqual(['domainReview', 'governance']);
    expect(by('ended')).toEqual(['decided', 'disqualified', 'withdrawn']);
    expect(by('paused')).toEqual(expect.arrayContaining(['triage', 'moreInfo']));
  });
});
