import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getCommitteeSummary } from '../../usecases/review/index.ts';
import { idParams } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'summary.get',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await getCommitteeSummary(deps, actor, input.params.id)),
});
