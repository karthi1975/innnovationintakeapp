// POST /api/submissions/{id}/doors/requirements/{rid}/ai-draft: ask AI to draft the answers to one door's questions.
// Order of refusals: who may ask (403, or 409 when the requirement is not workable), then whether this request type
// sets the help up for the door (409 NOT_CONFIGURED), then the stage, then the source. The model is not called here.
import type { RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { doorDraftAnswersSection, doorDraftSource, doorDraftTargets } from '../../ai/tasks/doorDraft.ts';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { projectForSubmitter } from '@intake/shared/policy/index';
import { committedAnswers } from '../doors/committed.ts';
import { guardRequirement } from '../doors/gate.ts';
import { loadDoorScope } from '../doors/scope.ts';
import { chooseDoorDraftContext, type DoorDraftContextDeps, type DoorDraftContextOptions } from './doorDraftContext.ts';
import { draftConfigOf, draftRequirementOf } from './doorDraftScope.ts';
import { audienceFor } from '../submissions/access.ts';
import { startAiJob } from './startJob.ts';

const notConfigured = (): DomainError =>
  new DomainError('NOT_CONFIGURED', 'AI drafting is not set up for this requirement.', { blockedBy: ['AI drafting is not set up for this requirement.'] });

/** The request answers the owner's own view shows them: the submitter projection, which is the one place that decides it. */
function ownerReadable(scope: Awaited<ReturnType<typeof loadDoorScope>>, actor: AuthContext): Record<QuestionId, AnswerValue> {
  const projected = projectForSubmitter(scope.def, actor, { submission: scope.ws, history: [], attachments: [] });
  if (!projected.ok) return {};
  return Object.fromEntries(Object.entries(projected.view.answers).map(([id, a]) => [id, a.value]));
}

export async function requestDoorDraft(deps: DoorDraftContextDeps, actor: AuthContext, id: string, rid: string, options: DoorDraftContextOptions = {}): Promise<RequestAiJobResponse> {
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

  // What the draft is made from is what the person asking may read: staff ask over everything committed; the owner over
  // what their own view of the request shows (not, for one, a governance answer staff committed before the decision).
  const committed = audienceFor(actor, ws) === 'submitter' ? ownerReadable(scope, actor) : committedAnswers(def, ws, scope.state.answers);
  const answers = doorDraftAnswersSection(def, committed);
  const source = doorDraftSource(def, committed);
  if (source === '') throw invalid('There is nothing to draft from yet.', { requirementId: ['Answer some of the request questions first, then ask for a draft.'] });

  // Retrieval or direct inference (ADR-A4), decided here by a rule in code and recorded on the job. A retrieval failure never stops the draft.
  const context = await chooseDoorDraftContext(deps, actor, scope, config, r.domain, options);
  return startAiJob(deps, actor, ws.id, 'doorDraft', r.domain, source, context, answers.lines.map((l) => ({ label: l.label, text: l.text, ...(l.questionId !== undefined ? { questionId: l.questionId } : {}) })));
}
