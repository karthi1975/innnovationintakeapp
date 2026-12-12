import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { recordExport } from '../../usecases/audit/index.ts';
import { recordExportBody } from './schemas.ts';

export const route = defineRoute({
  id: 'audit.exports',
  schema: { body: recordExportBody },
  run: async ({ actor, deps, input }) => created(await recordExport(deps, actor, input.body)),
});
