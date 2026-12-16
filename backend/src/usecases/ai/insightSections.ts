// The sections the governance summary (committeeSummary@2) reads: ADR-R8, ARCH-ai-assistance §2.5 step 3. The rule is code:
//
//   request          the requester's answers (the task's `sourceViewIds`), as every staff task reads them
//   door:<domain>    that routed domain's COMMITTED door answers only (what the owner typed and what staff published; never a draft
//                    and never a private uncommitted answer)
//   signoff:<domain> that domain's sign-off status and, when it signed off, its comment (the comment of a review that has since
//                    been reopened is not carried)
//
// Never in any section: attachments, the sponsor or any person's record, who signed, an `aiExcluded` question. A routed domain with
// nothing committed (no committed door answer, and not signed off) gets NO section; the code names it in `nothingYet`, so the model
// cannot make a claim about it. A review closed because its domain left the routing is not part of the request and is left out.
import type { DomainId } from '@intake/shared/definitions/types';
import type { Definition } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { InsightNothingYet } from '@intake/shared/ports/insights';
import { answersSection, mayReachModel, type SourceLine, type SourceSection } from '../../ai/sourceText.ts';
import { committedAnswers, requirementQuestionIds } from '../doors/committed.ts';
import { isRemovedReview } from '../review/removed.ts';
import type { AiDeps } from './deps.ts';

const STATUS_WORDS = { awaiting: 'In review', signedOff: 'Signed off', needsReReview: 'Needs another review' } as const;

/** The longest comment or door answer line carried (characters): a longer one is left out whole, never cut. */
const MAX_LINE = 1500;

export interface InsightSections {
  /** The sections to send, in order: `request`, then each routed domain's `door` and `signoff`. */
  sections: SourceSection[];
  /** Routed domains with nothing committed yet, in the definition's domain order. */
  nothingYet: InsightNothingYet[];
  /** Label of each domain id. */
  labels: Record<string, string>;
}

/** The door's committed answers as lines, in the order the door's requirements ask them. */
function doorLines(def: Definition, domain: DomainId, committed: Parameters<typeof effectiveAnswers>[1]): SourceLine[] {
  const effective = effectiveAnswers(def, committed);
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  const lines: SourceLine[] = [];
  const seen = new Set<string>();
  for (const r of (def.doorRequirements ?? []).filter((x) => x.domain === domain && x.status === 'active')) {
    for (const id of requirementQuestionIds(def, r)) {
      const q = byId.get(id);
      if (!q || seen.has(id) || !mayReachModel(q)) continue;
      seen.add(id);
      const text = formatAnswerText(q, effective[id]);
      if (text !== '' && text.length <= MAX_LINE) lines.push({ label: q.label, text });
    }
  }
  return lines;
}

export async function insightSections(
  deps: Pick<AiDeps, 'doors'>,
  def: Definition,
  ws: WorkflowSubmission,
  config: { sourceViewIds: string[] },
): Promise<InsightSections> {
  const sections: SourceSection[] = [answersSection(def, ws.answers, ws.followUps, config.sourceViewIds)];
  const nothingYet: InsightNothingYet[] = [];
  const labels: Record<string, string> = {};
  const reviews = ws.domainReviews.filter((r) => !isRemovedReview(ws, r));
  if (reviews.length === 0) return { sections, nothingYet, labels };
  const committed = committedAnswers(def, ws, (await deps.doors.load(ws.id)).answers);
  for (const d of def.domains) {
    const review = reviews.find((r) => r.domain === d.id);
    if (!review) continue;
    labels[d.id] = d.label;
    const door = doorLines(def, d.id, committed);
    if (door.length === 0 && review.status !== 'signedOff') {
      nothingYet.push({ domain: d.id, label: d.label });
      continue;
    }
    if (door.length > 0) sections.push({ tag: 'door', domain: d.id, lines: door });
    const comment = review.status === 'signedOff' ? review.comment?.trim() : undefined;
    const lines: SourceLine[] = [{ label: 'Status', text: STATUS_WORDS[review.status], textOnly: true }];
    if (comment !== undefined && comment !== '' && comment.length <= MAX_LINE) lines.push({ label: 'Comment', text: comment, textOnly: true });
    sections.push({ tag: 'signoff', domain: d.id, lines });
  }
  return { sections, nothingYet, labels };
}
