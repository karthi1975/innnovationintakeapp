import { z } from 'zod';
import type { DefinitionUpgradeRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { moveToDefinitionVersion } from '../../usecases/admin/index.ts';

// A blank reason is the policy's to refuse (409 REASON_REQUIRED), not the envelope's.
export const route = defineRoute({
  id: 'admin.submissions.upgrade',
  schema: {
    params: z.object({ id: z.string().min(1).max(64) }),
    body: z.object({ toVersion: z.number().int().min(1), reason: z.string().max(2000), expectedVersion: z.number().int().min(1) }),
  },
  run: async ({ actor, deps, input }) => ok(await moveToDefinitionVersion(deps, actor, input.params.id, input.body as DefinitionUpgradeRequest)),
});
