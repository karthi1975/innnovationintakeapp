import type { CreateSponsorRequest } from '@intake/shared/api/sponsors';
import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { createSponsor } from '../../usecases/sponsors/index.ts';
import { createSponsorBody } from './sponsorSchemas.ts';

export const route = defineRoute({
  id: 'admin.sponsors.create',
  schema: { body: createSponsorBody },
  run: async ({ actor, deps, input }) => created(await createSponsor(deps, actor, input.body as CreateSponsorRequest)),
});
