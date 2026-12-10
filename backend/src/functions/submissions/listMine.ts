import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listMine } from '../../usecases/submissions/index.ts';
import { pageQuery } from './schemas.ts';

export const route = defineRoute({
  id: 'submissions.listMine',
  schema: { query: z.object({ scope: z.literal('mine').optional(), ...pageQuery }) },
  run: async ({ actor, deps, input }) => ok(await listMine(deps, actor, input.query)),
});
