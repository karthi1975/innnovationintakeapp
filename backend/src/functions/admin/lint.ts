import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { lintDraft } from '../../usecases/admin/index.ts';
import { typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.lint',
  schema: { params: typeParams },
  run: async ({ actor, deps, input }) => ok(await lintDraft(deps, actor, input.params.typeId)),
});
