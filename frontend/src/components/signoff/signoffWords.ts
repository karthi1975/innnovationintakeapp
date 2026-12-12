import type { ReviewDisplayStatus } from '@intake/shared/api/review';
import type { AppBadgeVariant } from '../common/index.ts';

/** A review's state in words (never colour alone). */
export const REVIEW_STATUS: Readonly<Record<ReviewDisplayStatus, { word: string; variant: AppBadgeVariant }>> = {
  awaiting: { word: 'Waiting for review', variant: 'neutral' },
  signedOff: { word: 'Signed off', variant: 'success' },
  needsReReview: { word: 'Needs another look', variant: 'warning' },
  stale: { word: 'Out of date: answers changed after sign-off', variant: 'warning' },
};

/** "Security", "Security and Legal", "Security, Legal and Data". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export function whenText(iso: string | undefined): string {
  if (iso === undefined) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
}
