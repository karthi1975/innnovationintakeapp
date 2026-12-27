// The three staff tasks of T23 (domainScore, committeeSummary, followUps): the checks before a job is queued, and what the worker
// builds and keeps. They share one source, the request's own answers (the views the definition names), and one rule: everything the
// model returns is a SUGGESTION a named person confirms, and nothing here writes a score, a summary or a follow-up.
import type { RequestAiJobRequest, RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AiTaskConfig, AiTaskKind, Definition, DomainId, Rubric } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AiTaskJob } from '@intake/shared/ports/ai';
import type { LlmRequest } from '@intake/shared/ports/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import type { PrefillDrop } from '../../ai/drops.ts';
import { prepareDocuments, withReadNotes } from '../../ai/documents.ts';
import { answersSection, hasSource, type SourceSection } from '../../ai/sourceText.ts';
import { buildCommitteeSummaryRequest, buildCommitteeSummaryV2Request, committeeSummaryVersionFor, interpretCommitteeSummary, interpretCommitteeSummaryV2 } from '../../ai/tasks/committeeSummary.ts';
import { buildDomainScoreRequest, domainScoreConfigFor, interpretDomainScore, rubricFor } from '../../ai/tasks/domainScore.ts';
import { buildFollowUpsRequest, interpretFollowUps } from '../../ai/tasks/followUps.ts';
import { isRemovedReview } from '../review/removed.ts';
import type { LoadedSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { insightSections } from './insightSections.ts';
import { startAiJob } from './startJob.ts';

/** The seed's cap when a definition does not set `maxItems` (D-44), and the most a definition may ask for. */
export const DEFAULT_MAX_FOLLOW_UPS = 5;
const MAX_FOLLOW_UPS_LIMIT = 20;

export const maxFollowUps = (config: Pick<AiTaskConfig, 'maxItems'>): number =>
  Math.min(MAX_FOLLOW_UPS_LIMIT, Math.max(1, Math.trunc(config.maxItems ?? DEFAULT_MAX_FOLLOW_UPS)));

const unavailable = (): DomainError => new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
const wrongStage = (): DomainError => new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: ['AI help is not available at this stage of the request.'] });

/** The task's config for this request type; for a score it is the one that covers the domain. */
export function staffConfig(def: Pick<Definition, 'aiTasks'>, task: AiTaskKind, domain?: DomainId): AiTaskConfig | undefined {
  return task === 'domainScore' ? (domain === undefined ? undefined : domainScoreConfigFor(def, domain)) : def.aiTasks.find((c) => c.kind === task);
}

/** D-5: outside a local run (`scoringAvailable` false) a SAMPLE rubric never scores. */
export function assertRubricMayScore(deps: Pick<AiDeps, 'capabilities'>, rubric: Pick<Rubric, 'status'>): void {
  if (rubric.status === 'sample' && !deps.capabilities.scoringAvailable) {
    throw new DomainError('RUBRIC_NOT_APPROVED', 'Scoring is switched off here until an approved rubric is published.', {
      blockedBy: ['The only rubric is a sample. Scoring waits until an Admin publishes an approved rubric.'],
    });
  }
}

/** The review of a domain that is still part of the request, or the 409 that says it is not. */
export function openReview(ws: Pick<WorkflowSubmission, 'domainReviews' | 'routing'>, domain: DomainId): WorkflowSubmission['domainReviews'][number] {
  const review = ws.domainReviews.find((r) => r.domain === domain && !isRemovedReview(ws, r));
  if (!review) throw new DomainError('REQUIREMENT_UNMET', 'That domain is not reviewing this request.', { blockedBy: ['That domain is not reviewing this request.'] });
  return review;
}

/** The sections of the request's text a task reads: its `sourceViewIds`, plus the answered follow-ups. */
export function staffSections(def: Pick<Definition, 'questions' | 'views'>, ws: Pick<WorkflowSubmission, 'answers' | 'followUps'>, config: Pick<AiTaskConfig, 'sourceViewIds'>): SourceSection[] {
  return [answersSection(def, ws.answers, ws.followUps, config.sourceViewIds)];
}

/**
 * POST /api/submissions/{id}/ai-jobs for a staff task, after the policy has said who may ask. Refusals in order: no such help for
 * this request type, the stage, (score) the domain and its review, the rubric, nothing to work from, then the one-job-at-a-time
 * lock. The model is not called here.
 */
export async function requestStaffTask(deps: AiDeps, actor: AuthContext, loaded: Pick<LoadedSubmission, 'ws' | 'def'>, input: RequestAiJobRequest): Promise<RequestAiJobResponse> {
  const { ws, def } = loaded;
  const { task } = input;
  const domain = task === 'domainScore' ? input.domain : undefined;
  if (task !== 'domainScore' && input.domain !== undefined) throw invalid('Only a score is asked for one domain.', { domain: ['Leave the domain out.'] });

  const config = staffConfig(def, task, domain);
  if (!config) {
    if (task === 'domainScore' && domain !== undefined && def.aiTasks.some((c) => c.kind === 'domainScore')) {
      throw new DomainError('NOT_CONFIGURED', 'Scoring is not set up for this domain.', { blockedBy: ['Scoring is not set up for this domain.'] });
    }
    throw unavailable();
  }
  if (!config.stages.includes(ws.stage)) throw wrongStage();

  if (task === 'domainScore') {
    if (!def.domains.some((d) => d.id === domain)) throw notFound('That review domain does not exist.');
    openReview(ws, domain as DomainId);
    const rubric = rubricFor(def, config, domain as DomainId);
    if (!rubric) throw new DomainError('NOT_CONFIGURED', 'This domain has no rubric to score against.', { blockedBy: ['This domain has no rubric to score against.'] });
    assertRubricMayScore(deps, rubric);
  }
  if (!hasSource(staffSections(def, ws, config))) throw invalid('There is nothing to work from yet.', { task: ['Answer some of the request questions first, then ask for a draft.'] });

  return startAiJob(deps, actor, ws.id, task, domain, '');
}

/** What the worker needs to run one staff job: the model request and how to read what comes back. */
export interface PreparedStaffTask {
  request: LlmRequest;
  /** The payloads to keep as suggestions, and what was dropped. */
  interpret(json: unknown): { payloads: unknown[]; drops: PrefillDrop[] };
  /** For superseding the earlier pending draft of the same thing (a score belongs to one domain). */
  scope?: string;
}

/** Throws a plain Error when the job can no longer run (the worker records it as a failed job); the request was valid when queued. */
export async function prepareStaffTask(deps: AiDeps, job: AiTaskJob, ws: WorkflowSubmission, def: Definition): Promise<PreparedStaffTask> {
  const config = staffConfig(def, job.task, job.domain);
  if (!config) throw new Error('task not available');
  // Queued while the request was in a stage that offers this help, landing after it moved on: no model call, no suggestions.
  if (!config.stages.includes(ws.stage)) throw new Error('stage no longer offers this task');
  const sections = staffSections(def, ws, config);
  if (!hasSource(sections)) throw new Error('nothing to work from');
  const answersOnly = sections;
  const mode = deps.aiResponseFormat;

  if (job.task === 'domainScore') {
    const domain = job.domain as DomainId;
    openReview(ws, domain);
    const rubric = rubricFor(def, config, domain);
    if (!rubric) throw new Error('no rubric');
    assertRubricMayScore(deps, rubric);
    // D-59: only a score reads files, only of the kinds its config names, and only while uploads exist at all.
    const docs = deps.capabilities.attachmentsAvailable ? await prepareDocuments(deps, ws.id, config.documentKindIds, def.documentKinds, job.requestedBy) : { used: [] };
    const withDocs = docs.section ? [...answersOnly, docs.section] : answersOnly;
    const forModel = docs.section ? [...answersOnly, withReadNotes(docs.section, docs.used)] : answersOnly;
    const domainLabel = def.domains.find((d) => d.id === domain)?.label ?? domain;
    return {
      request: buildDomainScoreRequest({ rubric, domainLabel, sections: forModel, mode }),
      interpret: (json) => {
        const out = interpretDomainScore(json, { rubric, domain, sections: withDocs, documents: docs.used });
        return { payloads: out.payload ? [out.payload] : [], drops: out.drops };
      },
      scope: domain,
    };
  }
  if (job.task === 'committeeSummary' && committeeSummaryVersionFor(config) === 2) {
    // Version 2 (ADR-R8): named sections for the requester and each routed domain, every statement checked against the section it names.
    const insight = await insightSections(deps, def, ws, config);
    return {
      request: buildCommitteeSummaryV2Request({ sections: insight.sections, mode, ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) }),
      interpret: (json) => {
        const out = interpretCommitteeSummaryV2(json, { sections: insight.sections, nothingYet: insight.nothingYet, labels: insight.labels });
        return { payloads: out.payload ? [out.payload] : [], drops: out.drops };
      },
    };
  }
  if (job.task === 'committeeSummary') {
    return {
      request: buildCommitteeSummaryRequest({ sections, mode }),
      interpret: (json) => {
        const out = interpretCommitteeSummary(json, sections);
        return { payloads: out.payload ? [out.payload] : [], drops: out.drops };
      },
    };
  }
  if (job.task === 'followUps') {
    const maxItems = maxFollowUps(config);
    const asked = ws.followUps.filter((f) => f.status !== 'withdrawn').map((f) => f.label);
    return {
      request: buildFollowUpsRequest({ sections, asked, maxItems, mode }),
      interpret: (json) => {
        const out = interpretFollowUps(json, { sections, maxItems, asked });
        return { payloads: out.kept, drops: out.drops };
      },
    };
  }
  throw new Error('not a staff task');
}
