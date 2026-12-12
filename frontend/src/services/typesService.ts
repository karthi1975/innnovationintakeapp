/**
 * Request types and their definitions. The type list is `GET /api/types`; a definition is
 * `GET /api/types/{typeId}/definitions/{version}` -> `{ typeId, version, audience, definition }`.
 *
 * A request is answered against the definition version it was started on, so callers pass the request's
 * pinned `definitionVersion`; there is no "latest" read and no copy of a definition in the app. Tests get a
 * definition from the in-test fake API (`src/test/fakeSubmissionApi.ts`), never from this file.
 */
import type { Definition } from '@intake/shared/definitions/types';
import type { DefinitionResponse, SubmitterDefinition, TypesResponse, TypeSummary } from '@intake/shared/api/types';
import { endpoints } from '../config/api.ts';
import { get } from './api.ts';

/**
 * What the screens need of a definition: the sections, questions and views. A submitter is sent the submitter
 * part of the definition and staff the whole of it; both satisfy this, so the renderer never needs to know which.
 */
export type PinnedDefinition = Pick<Definition, 'sections' | 'questions' | 'views'> & Pick<SubmitterDefinition, 'doorRequirements' | 'documentKinds'>;

export const typesService = {
  /** The whole definition, for staff (stages, workflow). A submitter is sent only their part, and this refuses it. */
  getStaffDefinition: async (typeId: string, version: number): Promise<Definition> => {
    const res = await get<DefinitionResponse>(endpoints.typeDefinition(typeId, version));
    if (res.audience !== 'staff') throw new Error('The full definition is for staff only.');
    return res.definition;
  },

  list: async (): Promise<TypeSummary[]> => (await get<TypesResponse>(endpoints.types())).items,

  getDefinition: async (typeId: string, version: number): Promise<PinnedDefinition> =>
    (await get<DefinitionResponse>(endpoints.typeDefinition(typeId, version))).definition,
};
