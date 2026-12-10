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
  | { kind: 'definitionDraft'; dirty: boolean; typeLabel: string };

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
    case 'definitionDraft':
      return s.dirty ? { target: role('admin'), label: `Unpublished changes to ${s.typeLabel}` } : null;
  }
}

export const attentionTarget = (s: AttentionSubject): AttentionTarget | null => attention(s)?.target ?? null;
