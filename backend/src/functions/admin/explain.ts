import type { ExplainRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { explainCondition } from '../../usecases/admin/index.ts';
import { explainBody, typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.explain',
  schema: { params: typeParams, body: explainBody },
  run: async ({ actor, deps, input }) => ok(await explainCondition(deps, actor, input.params.typeId, input.body as ExplainRequest)),
});
