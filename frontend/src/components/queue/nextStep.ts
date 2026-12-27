import type { WorkItem } from '@intake/shared/api/workspace';

/** The step the person takes next, and where it is taken. The list opens the same place. */
export function nextStep(item: WorkItem): { label: string; href: string } {
  const workspace = `/submissions/${item.id}/workspace`;
  switch (item.why.kind) {
    case 'conflict':
    case 'flag':
      return { label: 'Settle it', href: workspace };
    case 'chooseReviewers':
      return { label: 'Decide where', href: workspace };
    case 'chooseBody':
      return { label: 'Send to governance', href: workspace };
    case 'waitingGovernance':
      return { label: 'Record the decision', href: `/submissions/${item.id}/governance` };
    default:
      return { label: 'Open the request', href: workspace };
  }
}
