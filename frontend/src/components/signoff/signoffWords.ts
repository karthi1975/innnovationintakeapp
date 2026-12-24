import type { ReviewDisplayStatus } from '@intake/shared/api/review';
import type { AppBadgeVariant } from '../common/index.ts';
import { dayWords } from '../common/dates.ts';

/** A review's state in words (never colour alone). */
export const REVIEW_STATUS: Readonly<Record<ReviewDisplayStatus, { word: string; variant: AppBadgeVariant }>> = {
  awaiting: { word: 'Waiting for review', variant: 'neutral' },
  signedOff: { word: 'Signed off', variant: 'success' },
  needsReReview: { word: 'Needs another look', variant: 'warning' },
  stale: { word: 'Needs another look', variant: 'warning' },
};

/** "Security", "Security and Legal", "Security, Legal and Data". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export function whenText(iso: string | undefined): string {
  if (iso === undefined) return '';
  return dayWords(iso, { year: 'always' });
}
