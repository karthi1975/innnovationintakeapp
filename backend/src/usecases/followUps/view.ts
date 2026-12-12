// What the analyst sees of the follow-up questions of one request: the AI's pending proposals and the follow-ups kept so far.
import type { FollowUpProposalView, FollowUpsResponse, FollowUpView } from '@intake/shared/api/followUps';
import type { ReviewActionState } from '@intake/shared/api/review';
import type { Definition } from '@intake/shared/definitions/types';
import type { StoredFollowUp, WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { hasSource } from '../../ai/sourceText.ts';
import { isFollowUpPayload } from '../../ai/tasks/followUps.ts';
import type { AiDeps } from '../ai/deps.ts';
import { newestPendingRun } from '../ai/staffDecision.ts';
import { maxFollowUps, staffSections } from '../ai/staffTask.ts';

const allowed: ReviewActionState = { allowed: true, reasons: [] };
const blocked = (...reasons: string[]): ReviewActionState => ({ allowed: false, reasons });

const stageNames = (def: Pick<Definition, 'workflow'>, ids: readonly string[]): string => ids.map((id) => `"${def.workflow.stages.find((s) => s.id === id)?.label ?? id}"`).join(' or ');

function followUpView(f: StoredFollowUp, answers: WorkflowSubmission['answers']): FollowUpView {
  const answer = f.status === 'answered' || f.status === 'sent' ? answers[f.id] : undefined;
  return {
    id: f.id,
    status: f.status,
    label: f.label,
    ...(f.help !== undefined ? { help: f.help } : {}),
    type: f.type,
    ...(f.options !== undefined ? { options: f.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
    ...(f.rationale !== undefined ? { rationale: f.rationale } : {}),
    editedByAnalyst: f.origin?.editedByBa === true,
    approvedBy: f.approvedBy?.name ?? '',
    approvedAt: f.approvedAt ?? '',
    ...(answer !== undefined ? { answer } : {}),
  };
}

export async function followUpsView(deps: Pick<AiDeps, 'aiSuggestions'>, def: Definition, ws: WorkflowSubmission): Promise<FollowUpsResponse> {
  const config = def.aiTasks.find((c) => c.kind === 'followUps');
  const reasons: string[] = [];
  if (!config) reasons.push('Follow-up questions are not set up for this request type.');
  else {
    if (!config.stages.includes(ws.stage)) reasons.push(`Follow-up questions are proposed while the request is in ${stageNames(def, config.stages)}.`);
    if (!hasSource(staffSections(def, ws, config))) reasons.push('There is nothing to work from yet.');
  }
  const proposals: FollowUpProposalView[] = (newestPendingRun(await deps.aiSuggestions.list(ws.id), 'followUps')).flatMap((s) =>
    isFollowUpPayload(s.payload)
      ? [
          {
            suggestionId: s.id,
            jobId: s.jobId,
            label: s.payload.label,
            ...(s.payload.help !== undefined ? { help: s.payload.help } : {}),
            type: s.payload.type,
            ...(s.payload.options !== undefined ? { options: s.payload.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
            rationale: s.payload.rationale,
            evidence: s.payload.evidence.map((e) => ({ quote: e.quote, ...(e.source !== undefined ? { source: e.source } : {}) })),
            status: 'pending' as const,
          },
        ]
      : [],
  );
  return {
    submissionId: ws.id,
    version: ws.version,
    maxItems: config ? maxFollowUps(config) : 0,
    request: reasons.length === 0 ? allowed : blocked(...reasons),
    proposals,
    followUps: ws.followUps.filter((f) => f.status !== 'withdrawn').map((f) => followUpView(f, ws.answers)),
  };
}
