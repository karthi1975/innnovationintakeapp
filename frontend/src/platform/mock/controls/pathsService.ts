export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/** GET /api/local/status and /api/local/paths (local runs only). */
import type { LocalPathsDto, LocalStatusDto } from '@intake/shared/api/localControls';
import { get } from '../../../services/api.ts';

export const localInfoService = {
  status: (): Promise<LocalStatusDto> => get<LocalStatusDto>('/local/status'),
  paths: (): Promise<LocalPathsDto> => get<LocalPathsDto>('/local/paths'),
};
