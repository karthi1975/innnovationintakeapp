/** The badge colour of a request's stage, the same on Home and on the request page: decided is green, stopped is red, a question is amber. */
import type { AppBadgeVariant } from '../common/index.ts';

export function stageVariant(stageId: string): AppBadgeVariant {
  if (stageId === 'draft') return 'neutral';
  if (stageId === 'moreInfo') return 'warning';
  if (stageId === 'decided') return 'success';
  if (stageId === 'disqualified' || stageId === 'withdrawn') return 'danger';
  return 'info';
}
