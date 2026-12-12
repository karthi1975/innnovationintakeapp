/** The words for door requirement states and history events. Screens say "IT domain", never "door". */
import type { DoorActionName } from '@intake/shared/api/doors';
import type { RequirementState } from '@intake/shared/engine/doors/index';
import type { AppBadgeVariant } from '../common/index.ts';

export const STATE_WORDS: Record<RequirementState, { label: string; variant: AppBadgeVariant }> = {
  inactive: { label: 'Not in use', variant: 'neutral' },
  notApplicable: { label: 'Not needed', variant: 'neutral' },
  mayApply: { label: 'May be needed', variant: 'warning' },
  notOpenYet: { label: 'Not open yet', variant: 'neutral' },
  notStarted: { label: 'Not started', variant: 'warning' },
  inProgress: { label: 'In progress', variant: 'info' },
  complete: { label: 'Complete', variant: 'success' },
  outOfDate: { label: 'Out of date', variant: 'warning' },
  waived: { label: 'Waived', variant: 'neutral' },
};

export const KIND_WORDS = {
  questions: 'Questions',
  producedDocument: 'Document we produce',
  requiredDocument: 'Document to attach',
  externalForm: 'Form in another system',
} as const;

/** Plain labels for the history events the IT domain work writes (the server sends the raw action when it has no label). */
export const DOOR_HISTORY_LABELS: Record<string, string> = {
  'door.waived': 'Requirement waived',
  'door.unwaived': 'Waiver undone',
  'door.answersSaved': 'IT domain answers saved',
  'door.carriedConfirmed': 'Carried answer confirmed',
  'door.formUpdated': 'Form in another system updated',
  'door.documentIssued': 'Document issued',
  'door.recordedElsewhere': 'Recorded as kept outside the app',
};

/** The label to show for a history event: the server's, unless it only repeated the raw `door.*` action. */
export function historyLabel(action: string, label: string): string {
  return DOOR_HISTORY_LABELS[action] ?? label;
}

/** When an action is not allowed, why in words (the server's reasons, or a plain fallback). */
export function whyNot(name: DoorActionName, state: { allowed: boolean; reasons: string[] } | undefined): string | null {
  if (!state || state.allowed) return null;
  return state.reasons.length > 0 ? state.reasons.join(' ') : `You cannot ${name === 'waive' ? 'waive this' : 'do this'} right now.`;
}
