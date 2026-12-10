import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { undoLastStep } from '../../usecases/workspace/index.ts';
import { idParams, version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.undo',
  schema: { params: idParams, body: z.object({ reason: z.string().max(2000), expectedVersion: version }) },
  run: async ({ actor, deps, input }) => ok(await undoLastStep(deps, actor, input.params.id, input.body)),
});
