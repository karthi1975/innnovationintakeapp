// PATCH /api/submissions/{id}/follow-ups/{fid}: the analyst changes the wording of an approved follow-up before it is sent.
// It stays an AI-proposed question (its origin is kept); the change is recorded as the analyst's. A sent follow-up is the
// submitter's now and cannot be changed under them.
import type { EditFollowUpRequest, FollowUpsResponse } from '@intake/shared/api/followUps';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { sameWords } from '../../ai/sourceText.ts';
import { checkFollowUpFields } from '../../ai/tasks/followUps.ts';
import type { AiDeps } from '../ai/deps.ts';
import { staleVersion } from '../ai/staffDecision.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import { followUpsView } from './view.ts';

export async function editFollowUp(deps: AiDeps, actor: AuthContext, id: string, followUpId: string, input: EditFollowUpRequest): Promise<FollowUpsResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('editFollowUp', actor, { def, submission: ws });
  if (ws.version !== input.expectedVersion) throw staleVersion(ws.version);
  const current = ws.followUps.find((f) => f.id === followUpId);
  if (!current || current.status === 'withdrawn') throw notFound('That follow-up question was not found.');
  if (current.status !== 'approved') {
    throw new DomainError('REQUIREMENT_UNMET', 'That question was already sent to the submitter, so it cannot be changed.', { blockedBy: ['That question was already sent to the submitter, so it cannot be changed.'] });
  }
  const checked = checkFollowUpFields(input);
  if (!checked.ok) throw invalid('That question cannot be used.', checked.fieldErrors);
  if (ws.followUps.some((f) => f.id !== current.id && f.status !== 'withdrawn' && sameWords(f.label, checked.fields.label))) {
    throw invalid('That question was already asked.', { label: ['This request already has that follow-up question.'] });
  }
  // Keep an option's id when its wording did not change, so nothing that points at it is lost.
  const options = checked.fields.options?.map((o) => ({ id: current.options?.find((c) => c.label === o.label)?.id ?? o.id, label: o.label }));
  const now = deps.clock.now();
  const { help: _help, options: _options, ...rest } = current;
  void _help;
  void _options;
  const updated = {
    ...rest,
    label: checked.fields.label,
    ...(checked.fields.help !== undefined ? { help: checked.fields.help } : {}),
    type: checked.fields.type,
    ...(options !== undefined ? { options } : {}),
    ...(current.origin !== undefined ? { origin: { ...current.origin, editedByBa: true } } : {}),
  };
  const next = { ...ws, followUps: ws.followUps.map((f) => (f.id === current.id ? updated : f)), updatedAt: now };
  const event = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'followUp.edited',
    visibility: 'staff' as const,
    detail: { followUpId: current.id },
  };
  await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
  const after = await loadSubmission(deps, id);
  return followUpsView(deps, after.def, after.ws);
}
