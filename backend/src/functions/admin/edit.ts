import type { EditRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { applyDraftEdit } from '../../usecases/admin/index.ts';
import { editBody, typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.edit',
  schema: { params: typeParams, body: editBody },
  run: async ({ actor, deps, input }) => ok(await applyDraftEdit(deps, actor, input.params.typeId, input.body as EditRequest)),
});
