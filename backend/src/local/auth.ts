export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// MockAuthenticator: maps the `X-Local-Persona` header to a seeded person. It exists only in the
// local run (ADR-5); the cloud wiring has no import path to this file.
import type { AuthContext, AuthRequest, Authenticator } from '@intake/shared/ports/index';
import { findPersona } from './personas.ts';

export const PERSONA_HEADER = 'x-local-persona';

export class MockAuthenticator implements Authenticator {
  async authenticate(request: AuthRequest): Promise<AuthContext | null> {
    const id = request.headers[PERSONA_HEADER];
    if (id === undefined || id === '') return null;
    const persona = findPersona(id);
    return persona ? { ...persona.auth, roles: [...persona.auth.roles] } : null;
  }
}
