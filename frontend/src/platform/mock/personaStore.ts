export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { create } from 'zustand';
import { PERSONAS, type Persona } from './personas.ts';

/** The only thing this app writes to browser storage: the chosen persona id (never answers). */
export const PERSONA_STORAGE_KEY = 'intake.mock.personaId';

function readStoredId(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(PERSONA_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStoredId(id: string | null): void {
  try {
    if (id === null) globalThis.sessionStorage?.removeItem(PERSONA_STORAGE_KEY);
    else globalThis.sessionStorage?.setItem(PERSONA_STORAGE_KEY, id);
  } catch {
    // Storage may be blocked; the choice then lasts until reload, which is acceptable.
  }
}

export const findPersona = (id: string | null): Persona | null => PERSONAS.find((p) => p.id === id) ?? null;

interface PersonaState {
  personaId: string | null;
  select: (id: string) => void;
  clear: () => void;
}

export const usePersonaStore = create<PersonaState>((set) => ({
  personaId: findPersona(readStoredId())?.id ?? null,
  select: (id) => {
    if (!findPersona(id)) return;
    writeStoredId(id);
    set({ personaId: id });
  },
  clear: () => {
    writeStoredId(null);
    set({ personaId: null });
  },
}));
