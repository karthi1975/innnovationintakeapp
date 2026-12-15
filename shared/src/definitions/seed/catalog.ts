// Request-type catalog (D-7, D-30, D-50). Stored separately from definitions.
// The list follows the Director's decision of 2026-12-14: one request type per IT domain; NPP removed.
import type { RequestType } from '../types.ts';
import { PUBLISH_ON_SEED, domainTypeDescription } from './domainTypes.ts';

export const INNOVATION_TYPE_ID = 'innovation';
export const INNOVATION_REFERENCE_PREFIX = 'INN';

// The eight domain types carry a draft question set and are published on seed (ARCH-domain-request-types §5);
// a type not listed in PUBLISH_ON_SEED stays "Not available yet".
const NOT_AVAILABLE = 'Not available yet: the question set has not been supplied.';
const domainEntry = (e: Omit<RequestType, 'description' | 'publishedVersion'>): RequestType =>
  PUBLISH_ON_SEED.includes(e.id)
    ? { ...e, description: domainTypeDescription(e.id), publishedVersion: 1 }
    : { ...e, description: NOT_AVAILABLE, publishedVersion: null };

export const REQUEST_TYPE_CATALOG: RequestType[] = [
  {
    id: INNOVATION_TYPE_ID,
    label: 'Innovation',
    description: 'An idea for a new product, service or improvement that is reviewed by a business analyst and routed to IT domains.',
    referencePrefix: INNOVATION_REFERENCE_PREFIX,
    order: 1,
    publishedVersion: 1,
  },
  domainEntry({
    id: 'security',
    label: 'Security',
    referencePrefix: 'SEC',
    order: 2,
  }),
  domainEntry({
    id: 'compliance',
    label: 'Compliance',
    referencePrefix: 'CMP',
    order: 3,
  }),
  domainEntry({
    id: 'legal',
    label: 'Legal',
    referencePrefix: 'LGL',
    order: 4,
  }),
  domainEntry({
    id: 'architecture',
    label: 'Architecture',
    referencePrefix: 'ARC',
    order: 5,
  }),
  domainEntry({
    id: 'edw',
    label: 'EDW',
    referencePrefix: 'EDW',
    order: 6,
  }),
  domainEntry({
    id: 'applications',
    label: 'Applications Portfolio',
    referencePrefix: 'APP',
    order: 7,
  }),
  domainEntry({
    id: 'ai',
    label: 'AI',
    referencePrefix: 'AI',
    order: 8,
  }),
  domainEntry({
    id: 'projectManagement',
    label: 'Project Management',
    referencePrefix: 'PM',
    order: 9,
  }),
];

// The single front door (ARCH-intelligent-routing §7.2). Not part of REQUEST_TYPE_CATALOG: it lives in FRONT_DOOR_SEED only.
export const IT_REQUEST_TYPE_ID = 'itRequest';
export const IT_REQUEST_REFERENCE_PREFIX = 'ITR';

export const IT_REQUEST_TYPE: RequestType = {
  id: IT_REQUEST_TYPE_ID,
  label: 'IT request',
  description: 'Start here for any request for IT work. Answer a few questions and we send it to the right IT teams.',
  referencePrefix: IT_REQUEST_REFERENCE_PREFIX,
  order: 0,
  publishedVersion: 1,
};
