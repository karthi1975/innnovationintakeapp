import type { Definition } from '@intake/shared/definitions/types';

/**
 * Whether the panel is shown at all: the definition has a requests corpus the reader may use. Read from the definition
 * the page already holds, never from a type id. The coordinator list (no `domain`) is for staff; a domain page needs a
 * corpus open to staff or to that domain. Requesters never reach these pages, and the server refuses them anyway.
 */
export function retrievalApplies(definition: Pick<Definition, 'retrieval'>, domain?: string): boolean {
  const corpora = definition.retrieval?.corpora ?? [];
  return corpora.some((c) => c.kind === 'requests' && (domain === undefined || c.audience === 'staff' || c.audience.domains.includes(domain)));
}
