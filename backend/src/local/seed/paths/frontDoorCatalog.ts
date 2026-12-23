export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The short path catalog of the front-door profile (ARCH-intelligent-routing §7.5): F01 to F10, in flow order, over the example
// requests (E1 to E6). Served by `GET /api/local/paths` under `frontDoor` in place of P01 to P68 (which stay in catalog.ts for `classic`). The
// response shape is the same. Nothing here is deployed.
import { IT_REQUEST_TYPE_ID } from '@intake/shared/definitions/seed/index';
import type { LocalPathDto, LocalPathsDto } from '@intake/shared/api/localControls';
import type { HandlerDeps } from '../../../http/types.ts';
import type { PersonaRecord } from '../../personas.ts';
import { frontDoorExample, reviewerPersonaOf, type ExampleKey } from '../frontDoor/examples.ts';

type Screen = 'newRequest' | 'edit' | 'detail' | 'workspace' | 'governance' | 'domain';

export interface FrontDoorPathSpec {
  id: string;
  title: string;
  /** The persona id to switch to. */
  persona: string;
  screen: Screen;
  /** The example it opens (none for F01). */
  example?: ExampleKey;
  /** For the `domain` screen. */
  domain?: string;
  note?: string;
}

export const FRONT_DOOR_PATH_CATALOG: readonly FrontDoorPathSpec[] = [
  { id: 'F01', title: 'Start a new IT request from the front door', persona: 'sam-ortiz', screen: 'newRequest' },
  { id: 'F02', title: 'Finish Part B, read the routing summary, and send to the IT domains', persona: 'sam-ortiz', screen: 'edit', example: 'E1' },
  { id: 'F03', title: 'Read which IT domains are involved, and why', persona: 'sam-ortiz', screen: 'detail', example: 'E2' },
  { id: 'F04', title: 'Read why Data was asked, answer its questions, and sign off', persona: reviewerPersonaOf('data'), screen: 'domain', domain: 'data', example: 'E2' },
  { id: 'F05', title: 'A "To check" domain: answer its questions, or flag that it is not Legal\'s', persona: reviewerPersonaOf('legal'), screen: 'domain', domain: 'legal', example: 'E2' },
  { id: 'F06', title: 'One domain done, the others still working: finish Architecture and sign off', persona: reviewerPersonaOf('architecture'), screen: 'domain', domain: 'architecture', example: 'E3' },
  { id: 'F07', title: 'All signed: send to governance and pick the body', persona: 'bea-lin', screen: 'workspace', example: 'E4' },
  { id: 'F08', title: 'Record the governance decision', persona: 'ada-park', screen: 'governance', example: 'E4', note: 'Do F07 first: the request must be with governance.' },
  { id: 'F09', title: 'Read the decision and the domain comments', persona: 'sam-ortiz', screen: 'detail', example: 'E5' },
  { id: 'F10', title: 'Nothing routed: add a domain with a reason and send, or close the request', persona: 'bea-lin', screen: 'workspace', example: 'E6' },
];

function linkFor(spec: FrontDoorPathSpec, id: string | undefined): string {
  switch (spec.screen) {
    case 'newRequest':
      return `/new/${IT_REQUEST_TYPE_ID}`;
    case 'edit':
      return `/submissions/${id}/edit`;
    case 'detail':
      return `/submissions/${id}`;
    case 'workspace':
      return `/submissions/${id}/workspace`;
    case 'governance':
      return `/submissions/${id}/governance`;
    case 'domain':
      return `/submissions/${id}/domains/${spec.domain}`;
  }
}

/** The catalog with every example resolved to its id (found by its owner's list and its title). A path whose example is not in the data is left out. */
export async function resolveFrontDoorPaths(deps: Pick<HandlerDeps, 'submissionReader'>, personas: readonly PersonaRecord[]): Promise<LocalPathsDto> {
  const idsByOwner = new Map<string, Map<string, string>>();
  const idsOf = async (ownerId: string): Promise<Map<string, string>> => {
    const known = idsByOwner.get(ownerId);
    if (known) return known;
    const owner = personas.find((p) => p.id === ownerId);
    const titles = new Map<string, string>();
    let cursor: string | undefined;
    do {
      const page = await deps.submissionReader.listByUser(owner?.auth.oid ?? '', { limit: 100, ...(cursor !== undefined ? { cursor } : {}) });
      for (const item of page.items) titles.set(item.title, item.id);
      cursor = page.cursor;
    } while (cursor !== undefined);
    idsByOwner.set(ownerId, titles);
    return titles;
  };

  const items: LocalPathDto[] = [];
  for (const spec of FRONT_DOOR_PATH_CATALOG) {
    const who = personas.find((p) => p.id === spec.persona);
    if (!who) continue;
    let requestId: string | undefined;
    let requestTitle: string | undefined;
    if (spec.example) {
      const example = frontDoorExample(spec.example);
      requestTitle = example.title;
      requestId = (await idsOf(example.owner)).get(example.title);
      if (requestId === undefined) continue;
    }
    items.push({
      id: spec.id,
      title: spec.title,
      persona: { id: who.id, name: who.auth.name },
      link: linkFor(spec, requestId),
      ...(requestTitle !== undefined ? { requestTitle } : {}),
      ...(spec.note !== undefined ? { note: spec.note } : {}),
    });
  }
  return { items };
}
