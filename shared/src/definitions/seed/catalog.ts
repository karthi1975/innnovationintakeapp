// Request-type catalog (D-7, D-30, D-50). Stored separately from definitions.
// The list follows the Director's decision of 2026-12-14: one request type per IT domain; NPP removed.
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
    id: 'security',
    label: 'Security',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'SEC',
    order: 2,
    publishedVersion: null,
  },
  {
    id: 'compliance',
    label: 'Compliance',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'CMP',
    order: 3,
    publishedVersion: null,
  },
  {
    id: 'legal',
    label: 'Legal',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'LGL',
    order: 4,
    publishedVersion: null,
  },
  {
    id: 'architecture',
    label: 'Architecture',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'ARC',
    order: 5,
    publishedVersion: null,
  },
  {
    id: 'edw',
    label: 'EDW',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'EDW',
    order: 6,
    publishedVersion: null,
  },
  {
    id: 'applications',
    label: 'Applications Portfolio',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'APP',
    order: 7,
    publishedVersion: null,
  },
  {
    id: 'ai',
    label: 'AI',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'AI',
    order: 8,
    publishedVersion: null,
  },
  {
    id: 'projectManagement',
    label: 'Project Management',
    description: 'Not available yet: the question set has not been supplied.',
    referencePrefix: 'PM',
    order: 9,
    publishedVersion: null,
  },
];
