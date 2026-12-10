import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { confirmRouting } from '../../usecases/workspace/index.ts';
import { idParams, version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.routingConfirm',
  schema: { params: idParams, body: z.object({ expectedVersion: version }) },
  run: async ({ actor, deps, input }) => ok(await confirmRouting(deps, actor, input.params.id, input.body)),
});
