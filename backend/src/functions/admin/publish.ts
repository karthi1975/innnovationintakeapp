import type { PublishRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { publishDraft } from '../../usecases/admin/index.ts';
import { publishBody, typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.publish',
  schema: { params: typeParams, body: publishBody },
  run: async ({ actor, deps, input }) => ok(await publishDraft(deps, actor, input.params.typeId, input.body as PublishRequest)),
});
