// POST /api/submissions/{id}/doors/requirements/{rid}/ai-draft: ask AI to draft the answers to one door's questions.
// Order of refusals: who may ask (403, or 409 when the requirement is not workable), then whether this request type
// sets the help up for the door (409 NOT_CONFIGURED), then the stage, then the source. The model is not called here.
import type { RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { doorDraftSource, doorDraftTargets } from '../../ai/tasks/doorDraft.ts';
import { committedAnswers } from '../doors/committed.ts';
import { guardRequirement } from '../doors/gate.ts';
import { loadDoorScope } from '../doors/scope.ts';
import type { AiDeps } from './deps.ts';
import { draftConfigOf, draftRequirementOf } from './doorDraftScope.ts';
import { startAiJob } from './startJob.ts';

const notConfigured = (): DomainError =>
  new DomainError('NOT_CONFIGURED', 'AI drafting is not set up for this requirement.', { blockedBy: ['AI drafting is not set up for this requirement.'] });

export async function requestDoorDraft(deps: AiDeps, actor: AuthContext, id: string, rid: string): Promise<RequestAiJobResponse> {
  const scope = await loadDoorScope(deps, id);
  const { ws, def } = scope;
  const r = guardRequirement(scope, actor, rid, 'aiDoorDraft');

  const config = draftConfigOf(def, r);
  // Two requirements of one door may ask the same view; the draft belongs to the first.
  if (!config || draftRequirementOf(def, config)?.id !== r.id) throw notConfigured();
  if (!config.stages.includes(ws.stage)) {
    throw new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: ['AI help is not available at this stage of the request.'] });
  }
  if (doorDraftTargets(def, config).length === 0) throw notConfigured();

  const source = doorDraftSource(def, committedAnswers(def, ws, scope.state.answers));
  if (source === '') throw invalid('There is nothing to draft from yet.', { requirementId: ['Answer some of the request questions first, then ask for a draft.'] });

  return startAiJob(deps, actor, ws.id, 'doorDraft', r.domain, source);
}
