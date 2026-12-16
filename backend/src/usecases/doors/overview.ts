// GET /api/submissions/{id}/doors
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { AuthContext } from '@intake/shared/ports/models';
import { authorize } from '../submissions/access.ts';
import type { DoorDeps } from './deps.ts';
import { loadDoorScope } from './scope.ts';
import { draftContextsFor, type DraftContextDeps } from '../ai/draftContextView.ts';
import { buildOverview } from './view.ts';

export async function getDoors(deps: DoorDeps & DraftContextDeps, actor: AuthContext, id: string): Promise<DoorsOverview> {
  const scope = await loadDoorScope(deps, id);
  authorize('readDoors', actor, { submission: scope.ws });
  return buildOverview(scope, actor, await draftContextsFor(deps, scope, actor));
}
