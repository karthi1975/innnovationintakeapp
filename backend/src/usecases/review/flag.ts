// "Flag as misrouted" (D-46). The reviewer's rules (a routed domain, an open review, no second open flag) are checked
// here; the flag itself is written by the shared misroute use-case, which the BA's resolution already uses.
import type { RaiseFlagRequest, RaiseFlagResponse } from '@intake/shared/api/review';
import type { DomainId } from '@intake/shared/definitions/types';
import { intakeRoleInText } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import { authorize } from '../submissions/access.ts';
import { raiseMisrouteFlag } from '../workspace/misroute.ts';
import type { ReviewDeps } from './deps.ts';
import { loadReviewForWrite } from './gate.ts';

const unmet = (why: string, code: 'REQUIREMENT_UNMET' | 'WRONG_STAGE' = 'REQUIREMENT_UNMET'): DomainError => new DomainError(code, why, { blockedBy: [why] });

export async function raiseFlag(deps: ReviewDeps, actor: AuthContext, id: string, domain: DomainId, input: RaiseFlagRequest): Promise<RaiseFlagResponse> {
  const { ws, def, review } = await loadReviewForWrite(deps, actor, id, domain);
  authorize('flagMisrouted', actor, { def, submission: ws, domain });
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  if (stage?.signOffOpen !== true) throw unmet(`A request can be flagged only while it is in review, not in "${stage?.label ?? ws.stage}".`, 'WRONG_STAGE');
  if (review.closedAt !== undefined) throw unmet('This review is closed.');
  if (ws.misrouteFlags.some((f) => f.domain === domain && f.status === 'open')) throw unmet(`You already flagged this request and ${intakeRoleInText(def)} has not answered yet.`);
  return { flag: await raiseMisrouteFlag(deps, actor, id, domain, { reason: input.reason }) };
}
