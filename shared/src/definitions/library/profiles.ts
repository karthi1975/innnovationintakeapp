// Library item `door-profiles`: one short guidance paragraph per door that has library requirements. Contacts are never set here (D-58).
import type { DefinitionEdit } from '../edits.ts';
import type { LibraryItem } from './common.ts';

const GUIDANCE: [string, string][] = [
  ['data', 'What the Data team needs from a request routed to it.'],
  ['security', 'What the Security team needs from a request routed to it.'],
  ['compliance', 'What the Compliance team needs from a request routed to it.'],
  ['legal', 'What the Legal team needs from a request routed to it.'],
  ['architecture', 'What the Architecture team needs from a request routed to it.'],
  ['applications', 'What the Applications and Portfolio team needs from a request routed to it.'],
];

export const DOOR_PROFILES: LibraryItem = {
  id: 'door-profiles',
  label: 'IT domain profiles',
  description: 'A short guidance line for each IT domain that has library requirements. Contacts stay empty until an Admin enters them.',
  requires: [],
  edits: GUIDANCE.map(([domain, guidance]): DefinitionEdit => ({ op: 'add', collection: 'doorProfile', item: { domain, guidance, contacts: [] } })),
};
