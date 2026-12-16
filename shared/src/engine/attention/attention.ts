// Who an item is waiting for (ARCH "Attention list", D-39). The item mapper writes the result into GSI5.
import type { DomainId, Role } from '../../definitions/types.ts';

/** `USER#<oid>` or `ROLE#<role>`; the caller prefixes `ATTN#`. */
export type AttentionTarget = `USER#${string}` | `ROLE#${string}`;

export interface AttentionResult {
  target: AttentionTarget;
  /** What the home page and header show. */
  label: string;
}

export type AttentionSubject =
  | {
      kind: 'submission';
      stageKind: 'draft' | 'active' | 'terminal';
      /** The stage's `owner`. */
      stageOwner: Role | 'routedDomains';
      ownerOid: string;
      assigneeOid?: string | undefined;
      /** True once the owner has seen the decision (`decisionSeenAt` is set). */
      decisionSeen?: boolean | undefined;
    }
  | {
      kind: 'domainReview';
      domain: DomainId;
      domainLabel: string;
      status: 'awaiting' | 'signedOff' | 'needsReReview';
      assigneeOid?: string | undefined;
    }
  | { kind: 'misrouteFlag'; status: 'open' | 'resolved'; domainLabel: string; assigneeOid?: string | undefined }
  /** Pending proposals are counted on the submission root, which already targets the BA. */
  | { kind: 'followUpProposals'; count: number }
  /**
   * Checks the requester kept when sending (ARCH-ai-assistance 2.2, `routing.checkKept`). `open` counts the ones the intake
   * coordinator has not dismissed. The sentence names the first one when its question label and phrase are known.
   */
  | { kind: 'checkKept'; stageKind: 'draft' | 'active' | 'terminal'; open: number; first?: { questionLabel: string; phrase: string } | undefined }
  | { kind: 'definitionDraft'; dirty: boolean; typeLabel: string };

/** The sentence the coordinator reads for one kept check. */
export const keptCheckSentence = (questionLabel: string, phrase: string): string =>
  `The requester kept \u201cNo\u201d for ${questionLabel} although the description mentions \u201c${phrase}\u201d`;

/** The work-queue row for a request with open kept checks (the queue shows it whatever stage the request is in). */
export const keptChecksQueueReason = (open: number): string =>
  open === 1 ? 'The requester kept an answer the description may contradict' : `The requester kept ${open} answers the description may contradict`;

const user = (oid: string): AttentionTarget => `USER#${oid}`;
const role = (r: string): AttentionTarget => `ROLE#${r}`;

export function attention(s: AttentionSubject): AttentionResult | null {
  switch (s.kind) {
    case 'submission': {
      if (s.stageKind === 'terminal') return s.decisionSeen === true ? null : { target: user(s.ownerOid), label: 'Decision recorded' };
      if (s.stageOwner === 'routedDomains') return null;
      if (s.stageOwner === 'submitter') {
        return { target: user(s.ownerOid), label: s.stageKind === 'draft' ? 'Finish your draft' : "You've been asked a question" };
      }
      if (s.stageOwner === 'ba') {
        return s.assigneeOid !== undefined ? { target: user(s.assigneeOid), label: 'Waiting for you' } : { target: role('ba'), label: 'Unassigned' };
      }
      return { target: role(s.stageOwner), label: 'Waiting for you' };
    }
    case 'domainReview': {
      if (s.status === 'signedOff') return null;
      const label = `Sign-off needed for ${s.domainLabel}`;
      return { target: s.assigneeOid !== undefined ? user(s.assigneeOid) : role(`domain:${s.domain}`), label };
    }
    case 'misrouteFlag': {
      if (s.status !== 'open') return null;
      return { target: s.assigneeOid !== undefined ? user(s.assigneeOid) : role('ba'), label: `Flagged as misrouted by ${s.domainLabel}` };
    }
    case 'followUpProposals':
      return null;
    case 'checkKept': {
      if (s.stageKind !== 'active' || s.open <= 0) return null;
      const label = s.first !== undefined && s.open === 1 ? keptCheckSentence(s.first.questionLabel, s.first.phrase) : `The requester kept ${s.open} answers the description may contradict`;
      return { target: role('ba'), label };
    }
    case 'definitionDraft':
      return s.dirty ? { target: role('admin'), label: `Unpublished changes to ${s.typeLabel}` } : null;
  }
}

export const attentionTarget = (s: AttentionSubject): AttentionTarget | null => attention(s)?.target ?? null;
