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

/** Plain labels for the history events the IT domain work and the files write (the server sends the raw action when it has no label). */
export const DOOR_HISTORY_LABELS: Record<string, string> = {
  'door.waived': 'Requirement waived',
  'door.unwaived': 'Waiver undone',
  'door.answersSaved': 'IT domain answers saved',
  'door.carriedConfirmed': 'Carried answer confirmed',
  'door.formUpdated': 'Form in another system updated',
  'door.documentIssued': 'Document issued',
  'door.recordedElsewhere': 'Recorded as kept outside the app',
  // Files on a request (staff history). The server writes only the file's id and size, never its name.
  'attachment.added': 'File added',
  'attachment.removed': 'File removed',
  'attachment.retagged': 'File marked as a different kind of document',
};

/** The label to show for a history event: the server's, unless it only repeated a raw `door.*` or `attachment.*` action. */
export function historyLabel(action: string, label: string): string {
  return DOOR_HISTORY_LABELS[action] ?? label;
}

/** When an action is not allowed, why in words (the server's reasons, or a plain fallback). */
export function whyNot(name: DoorActionName, state: { allowed: boolean; reasons: string[] } | undefined): string | null {
  if (!state || state.allowed) return null;
  return state.reasons.length > 0 ? state.reasons.join(' ') : `You cannot ${name === 'waive' ? 'waive this' : 'do this'} right now.`;
}

/** The badge on every item that comes from the local sample set-up (ARCH-local-mock 2.3). */
export const SAMPLE_BADGE_TEXT = 'SAMPLE SET-UP — not a decision';

const OPEN_QUESTION_WORDS: Record<string, string> = {
  'O-19': 'what each IT domain asks for and who answers',
  'O-20': 'whether EDW, AI and NPP are request types of their own',
  'O-21': 'what the EDW intake questions are for',
  'O-22': 'whether the IRQ form is only tracked or asked in the app',
  'O-23': 'how a vendor security workbook (HECVAT) is handled',
  'O-24': 'what the Lean Business Case is and who writes it',
  'O-25': 'whether an AI conversation is wanted',
  'O-26': 'the front page for every kind of request',
  'O-27': 'what NPP stands for',
  'O-28': 'copying the supplied files',
  'O-29': 'what an unfinished requirement blocks',
  'O-30': 'when a requirement is worked on',
  'O-31': 'what the owner sees of it',
  'O-32': 'waiving, which answer means there is a vendor, and keeping a file outside the app',
};

/** The open questions a sample item stands in for, in words. With none named, the whole range O-19 to O-32. */
export function openQuestionWords(ids: readonly string[] | undefined): string {
  const known = (ids ?? []).filter((id) => OPEN_QUESTION_WORDS[id] !== undefined);
  if (known.length === 0) return 'Made up for local testing. Open questions O-19 to O-32 are still open: what each IT domain asks for, when it is worked on, what it blocks and what the owner sees.';
  return `Made up for local testing. Still open: ${known.map((id) => `${id} (${OPEN_QUESTION_WORDS[id]})`).join('; ')}.`;
}
