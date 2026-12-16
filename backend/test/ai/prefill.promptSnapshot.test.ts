// IR-9: the Innovation prefill prompt must stay byte-identical when nothing is configured for the new additions.
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { buildPrefillRequest, prefillTargets } from '../../src/ai/tasks/prefill.ts';

const NARRATIVE = 'Our nurses call patients after discharge.\nWe would like automated text reminders.';

function innovationRequest(mode: 'json_schema' | 'json_object') {
  const config = INNOVATION_DEFINITION.aiTasks.find((c) => c.kind === 'prefill')!;
  return buildPrefillRequest({ targets: prefillTargets(INNOVATION_DEFINITION, config), narrative: NARRATIVE, mode }).request;
}

describe('the Innovation prefill prompt', () => {
  it('json_schema request is unchanged', () => expect(innovationRequest('json_schema')).toMatchSnapshot());
  it('json_object request is unchanged', () => expect(innovationRequest('json_object')).toMatchSnapshot());
});
