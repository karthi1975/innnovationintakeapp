import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { sponsorHistory } from '../../usecases/sponsors/index.ts';
import { sponsorParams } from './sponsorSchemas.ts';

export const route = defineRoute({
  id: 'admin.sponsors.history',
  schema: { params: sponsorParams },
  run: async ({ actor, deps, input }) => ok(await sponsorHistory(deps, actor, input.params.sponsorId)),
});
