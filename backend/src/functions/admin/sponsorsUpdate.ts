import type { UpdateSponsorRequest } from '@intake/shared/api/sponsors';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { updateSponsor } from '../../usecases/sponsors/index.ts';
import { sponsorParams, updateSponsorBody } from './sponsorSchemas.ts';

export const route = defineRoute({
  id: 'admin.sponsors.update',
  schema: { params: sponsorParams, body: updateSponsorBody },
  run: async ({ actor, deps, input }) => ok(await updateSponsor(deps, actor, input.params.sponsorId, input.body as UpdateSponsorRequest)),
});
