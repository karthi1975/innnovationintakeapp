import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { assignRequest } from '../../usecases/workspace/index.ts';
import { idParams, version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.assign',
  schema: {
    params: idParams,
    body: z.object({ oid: z.string().min(1).max(100).nullable(), name: z.string().max(200).optional(), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await assignRequest(deps, actor, input.params.id, input.body)),
});
