import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getDefinition } from '../../usecases/types.ts';

const params = z.object({
  typeId: z.string().min(1).max(64),
  version: z
    .string()
    .regex(/^[1-9]\d{0,8}$/, 'The version is a whole number of 1 or more.')
    .transform(Number),
});

export const route = defineRoute({
  id: 'types.getDefinition',
  schema: { params },
  run: async ({ actor, deps, input }) => ok(await getDefinition(deps, actor, input.params.typeId, input.params.version)),
});
