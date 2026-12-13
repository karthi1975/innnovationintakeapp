import type { PutIntakeContactRequest } from '@intake/shared/api/sponsors';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { putIntakeContact } from '../../usecases/sponsors/index.ts';
import { putIntakeContactBody } from './sponsorSchemas.ts';

export const route = defineRoute({
  id: 'admin.settings.intakeContact',
  schema: { body: putIntakeContactBody },
  run: async ({ actor, deps, input }) => ok(await putIntakeContact(deps, actor, input.body as PutIntakeContactRequest)),
});
