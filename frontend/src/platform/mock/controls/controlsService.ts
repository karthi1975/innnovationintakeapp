export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/** GET, PUT and DELETE /api/local/controls (local runs only). */
import type { LocalControlSetRequest, LocalControlsDto } from '@intake/shared/api/localControls';
import { del, get, put } from '../../../services/api.ts';

const URL = '/local/controls';

export const controlsService = {
  get: (): Promise<LocalControlsDto> => get<LocalControlsDto>(URL),
  set: (body: LocalControlSetRequest): Promise<LocalControlsDto> => put<LocalControlsDto>(URL, body),
  allOff: (): Promise<LocalControlsDto> => del<LocalControlsDto>(URL),
};
