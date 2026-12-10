import type { StageStripItem } from '../../components/layout/index.ts';

/** FIXTURE until T10: build the strip from the workflow definition exported by shared/. */
export const STAGE_FIXTURE: readonly StageStripItem[] = [
  { id: 'draft', label: 'Draft', state: 'done' },
  { id: 'triage', label: 'First review', state: 'current' },
  { id: 'moreInfo', label: 'More information', state: 'unavailable', reason: 'Only used if the reviewer needs to ask you something.' },
  { id: 'assessment', label: 'Assessment', state: 'upcoming' },
  { id: 'domainReview', label: 'Domain review', state: 'upcoming', reason: 'Starts after assessment.' },
  { id: 'governance', label: 'Governance decision', state: 'upcoming' },
];
