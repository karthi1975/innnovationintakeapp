import type { ImportLibraryRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { importLibraryItem } from '../../usecases/admin/index.ts';
import { importLibraryBody, typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.importLibrary',
  schema: { params: typeParams, body: importLibraryBody },
  run: async ({ actor, deps, input }) => ok(await importLibraryItem(deps, actor, input.params.typeId, input.body as ImportLibraryRequest)),
});
