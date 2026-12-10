import { routes } from '../../backend/src/http/routes.manifest.ts';
import { schema } from '@intake/backend/adapters/table/schema';
import { WORKSPACE } from '@intake/shared';

export const ok = [routes, schema, WORKSPACE];
