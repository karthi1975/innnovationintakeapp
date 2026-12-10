import { created, ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { openDraft } from '../../usecases/admin/index.ts';
import { typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.open',
  schema: { params: typeParams },
  run: async ({ actor, deps, input }) => {
    const r = await openDraft(deps, actor, input.params.typeId);
    return r.created ? created(r) : ok(r);
  },
});
