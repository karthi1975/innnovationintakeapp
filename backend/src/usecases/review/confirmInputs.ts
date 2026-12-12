// What a confirmed score or committee summary was made from, beyond the request's own answers (QA re-run M2). A score reads the
// committed answers of its own IT domain and the documents of the kinds its task names that it could read (kind and id; never the file name or the file's status);
// a summary reads every IT domain's committed answers. The inputs are hashed with the request's answers (`confirmationHash`), a hash
// of its own: the sign-off hash is not touched. A request with no IT-domain work and no readable documents reads nothing here.
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { ConfirmationInputs } from '@intake/shared/engine/workflow/index';
import { confirmedBeforeChange } from '@intake/shared/engine/workflow/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { AttachmentRecord, AttachmentStore } from '@intake/shared/ports/attachments';
import type { DoorStore } from '@intake/shared/ports/doors';
import { domainScoreConfigFor } from '../../ai/tasks/domainScore.ts';
import { committedAnswers, requirementQuestionIds } from '../doors/committed.ts';

export interface ConfirmInputDeps {
  doors?: DoorStore | undefined;
  attachments?: AttachmentStore | undefined;
  /** Decides which files can be read; absent, only `clean` files count. */
  attachmentConfig?: Pick<AttachmentConfig, 'scanning'> | undefined;
}

/** Same rule as the score's document reader: clean, or not scanned where nothing scans (a local run without the sample check). */
const readable = (a: AttachmentRecord, config: ConfirmInputDeps['attachmentConfig']): boolean => a.status === 'clean' || (a.status === 'notScanned' && config?.scanning === 'none');

async function committedDoorAnswers(deps: ConfirmInputDeps, def: Definition, ws: WorkflowSubmission, domain?: DomainId): Promise<ConfirmationInputs['doorAnswers']> {
  const reqs = (def.doorRequirements ?? []).filter((r) => domain === undefined || r.domain === domain);
  if (deps.doors === undefined || reqs.length === 0) return {};
  const ids = new Set(reqs.flatMap((r) => requirementQuestionIds(def, r)));
  if (ids.size === 0) return {};
  const committed = committedAnswers(def, ws, (await deps.doors.load(ws.id)).answers);
  return Object.fromEntries(Object.entries(committed).filter(([id]) => ids.has(id)));
}

/** A score's inputs: its IT domain's committed answers and the documents of the kinds its task reads. */
export async function scoreInputs(deps: ConfirmInputDeps, def: Definition, ws: WorkflowSubmission, domain: DomainId): Promise<ConfirmationInputs> {
  const kindIds = domainScoreConfigFor(def, domain)?.documentKindIds ?? [];
  const files =
    deps.attachments === undefined || kindIds.length === 0
      ? []
      : (await deps.attachments.listBySubmission(ws.id)).flatMap((a) => (a.documentKindId !== undefined && kindIds.includes(a.documentKindId) && readable(a, deps.attachmentConfig) ? [{ id: a.id, kindId: a.documentKindId, status: 'readable' }] : []));
  return { doorAnswers: await committedDoorAnswers(deps, def, ws, domain), files };
}

/** A summary's inputs: every IT domain's committed answers. */
export async function summaryInputs(deps: ConfirmInputDeps, def: Definition, ws: WorkflowSubmission): Promise<ConfirmationInputs> {
  return { doorAnswers: await committedDoorAnswers(deps, def, ws) };
}

/** Which confirmations on the request were made from inputs that have since changed; nothing when none has been confirmed. */
export async function confirmedOutdated(deps: ConfirmInputDeps, def: Definition, ws: WorkflowSubmission): Promise<{ summary: boolean; domains: Record<string, boolean> } | undefined> {
  const domains: Record<string, boolean> = {};
  for (const r of ws.domainReviews) {
    const a = r.assessment;
    if (a === undefined || a.confirmedBy === undefined) continue;
    domains[r.domain] = confirmedBeforeChange(def, ws, a.answersHash, await scoreInputs(deps, def, ws, r.domain));
  }
  const cs = ws.committeeSummary;
  const summary = cs !== undefined && cs.confirmedBy !== undefined && confirmedBeforeChange(def, ws, cs.answersHash, await summaryInputs(deps, def, ws));
  return cs?.confirmedBy === undefined && Object.keys(domains).length === 0 ? undefined : { summary, domains };
}
