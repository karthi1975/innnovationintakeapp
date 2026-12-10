// GET /api/me: who is signed in and what this stage can do.
import type { MeResponse, Capabilities } from '@intake/shared/api/me';
import type { AuthContext } from '@intake/shared/ports/models';

export interface MeDeps {
  capabilities: Capabilities;
}

const DOMAIN_ROLE = /^domain:(.+)$/;

export function getMe(deps: MeDeps, ctx: AuthContext): MeResponse {
  const domains = ctx.roles.flatMap((r) => {
    const m = DOMAIN_ROLE.exec(r);
    return m?.[1] ? [m[1]] : [];
  });
  return {
    oid: ctx.oid,
    email: ctx.email,
    name: ctx.name,
    ...(ctx.department !== undefined ? { department: ctx.department } : {}),
    roles: [...ctx.roles],
    domains,
    capabilities: { ...deps.capabilities },
  };
}
