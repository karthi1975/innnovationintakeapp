import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { issueDocument } from '../../usecases/doors/index.ts';
import { issueBody, requirementParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.issue',
  schema: { params: requirementParams, body: issueBody },
  run: async ({ actor, deps, input }) => created(await issueDocument(deps, actor, input.params.id, input.params.rid, input.body)),
});
