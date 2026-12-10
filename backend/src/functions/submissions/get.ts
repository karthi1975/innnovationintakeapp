import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getSubmission } from '../../usecases/submissions/index.ts';
import { idParams } from './schemas.ts';

export const route = defineRoute({
  id: 'submissions.get',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await getSubmission(deps, actor, input.params.id)),
});
