// Request-type catalog (D-7, D-30, D-50). Stored separately from definitions.
import type { RequestType } from '../types.ts';

export const INNOVATION_TYPE_ID = 'innovation';
export const INNOVATION_REFERENCE_PREFIX = 'INN';

export const REQUEST_TYPE_CATALOG: RequestType[] = [
  {
    id: INNOVATION_TYPE_ID,
    label: 'Innovation',
    description: 'An idea for a new product, service or improvement that is reviewed by a business analyst and routed to IT domains.',
    referencePrefix: INNOVATION_REFERENCE_PREFIX,
    order: 1,
    publishedVersion: 1,
  },
  {
    id: 'npp',
    label: 'NPP',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'NPP',
    order: 2,
    publishedVersion: null,
  },
  {
    id: 'ai',
    label: 'AI',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'AI',
    order: 3,
    publishedVersion: null,
  },
  {
    id: 'edw',
    label: 'EDW',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'EDW',
    order: 4,
    publishedVersion: null,
  },
];
