import { beforeEach, describe } from 'vitest';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { referenceRaceTests } from './referenceRace.suite.ts';

describe('reference numbers under concurrent submits (in-memory table)', () => {
  let rt: TestRuntime;
  let call: ReturnType<typeof apiFor>;
  beforeEach(async () => {
    rt = await buildTestDeps({ people: PEOPLE });
    call = apiFor(rt.deps);
  });
  referenceRaceTests(() => call, () => (ref) => rt.deps.submissionReader.findIdByReference(ref));
});
