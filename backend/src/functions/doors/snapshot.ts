import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getSnapshot } from '../../usecases/doors/index.ts';
import { snapshotParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.snapshot',
  schema: { params: snapshotParams },
  run: async ({ actor, deps, input }) => ok(await getSnapshot(deps, actor, input.params.id, input.params.rid, input.params.n)),
});
