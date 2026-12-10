/** GET /api/me: the signed-in person, their roles and what this stage can do. */
import type { MeResponse } from '@intake/shared/api/me';
import { endpoints } from '../config/api.ts';
import { get } from './api.ts';

export const meService = {
  get: (): Promise<MeResponse> => get<MeResponse>(endpoints.me()),
};
