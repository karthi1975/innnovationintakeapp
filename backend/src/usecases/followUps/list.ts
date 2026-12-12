// GET /api/submissions/{id}/follow-ups: the AI's pending proposals and the follow-ups kept so far (a BA or an admin).
import type { FollowUpsResponse } from '@intake/shared/api/followUps';
import type { AuthContext } from '@intake/shared/ports/models';
import type { AiDeps } from '../ai/deps.ts';
import { authorize, loadSubmission } from '../submissions/access.ts';
import { followUpsView } from './view.ts';

export async function listFollowUps(deps: AiDeps, actor: AuthContext, id: string): Promise<FollowUpsResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('aiStaffTask', actor, { def, submission: ws });
  return followUpsView(deps, def, ws);
}
