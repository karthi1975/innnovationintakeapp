import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { saveDoorAnswers } from '../../usecases/doors/index.ts';
import { idParams, saveAnswersBody } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.saveAnswers',
  schema: { params: idParams, body: saveAnswersBody },
  run: async ({ actor, deps, input }) => ok(await saveDoorAnswers(deps, actor, input.params.id, input.body)),
});
