// What a sign-off covers includes the reply to a request for information (it is a question of the definition, not a decision question). So a
// second "ask for more information", which takes the earlier reply off the request, changes the hash a standing sign-off was made against.
// This is only reachable after a reopen (the step is from triage and assessment, where a sign-off stands only on a reopened request).
// The test states the fact so a change to it is a choice, not an accident.
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION } from '../../definitions/seed/innovation.ts';
import { IT_REQUEST_DEFINITION } from '../../definitions/seed/itRequest.ts';
import { INFO_RESPONSE_VIEW_ID } from '../../definitions/seed/index.ts';
import { currentAnswersHash, signOffQuestionIds } from './index.ts';

describe('the sign-off hash and the reply to a request for information', () => {
  for (const [name, def] of [
    ['Innovation', INNOVATION_DEFINITION],
    ['IT request', IT_REQUEST_DEFINITION],
  ] as const) {
    it(`${name}: the reply is signed off with the rest, so removing it changes the hash`, () => {
      const reply = def.views.find((v) => v.id === INFO_RESPONSE_VIEW_ID)?.questionIds ?? [];
      expect(signOffQuestionIds(def)).toEqual(expect.arrayContaining(reply));
      const base = { 'basics.title': 'A title' } as never;
      const withReply = { 'basics.title': 'A title', ...Object.fromEntries(reply.map((q) => [q, 'Their reply.'])) } as never;
      expect(currentAnswersHash(def, { answers: withReply })).not.toBe(currentAnswersHash(def, { answers: base }));
    });
  }
});
