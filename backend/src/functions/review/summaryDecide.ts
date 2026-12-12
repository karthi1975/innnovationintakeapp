import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideCommitteeSummary } from '../../usecases/review/index.ts';
import { idParams } from '../submissions/schemas.ts';
import { decideSummaryBody } from './schemas.ts';

export const route = defineRoute({
  id: 'summary.decide',
  schema: { params: idParams, body: decideSummaryBody },
  run: async ({ actor, deps, input }) => ok(await decideCommitteeSummary(deps, actor, input.params.id, input.body)),
});
