import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { discardDraft } from '../../usecases/admin/index.ts';
import { typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.discard',
  schema: { params: typeParams },
  run: async ({ actor, deps, input }) => ok(await discardDraft(deps, actor, input.params.typeId)),
});
