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

export const findPersona = (id: string | null, list: readonly Persona[] = usePersonaStore.getState().personas): Persona | null => list.find((p) => p.id === id) ?? null;

interface PersonaState {
  personaId: string | null;
  /** The people the picker offers: the built-in list until the server's list arrives. */
  personas: readonly Persona[];
  setPersonas: (list: readonly Persona[]) => void;
  select: (id: string) => void;
  clear: () => void;
}

export const usePersonaStore = create<PersonaState>((set, get) => ({
  personaId: PERSONAS.find((p) => p.id === readStoredId())?.id ?? null,
  personas: PERSONAS,
  setPersonas: (list) => {
    set({ personas: list });
    // Someone chosen earlier who this server does not offer goes back to the picker.
    const id = get().personaId;
    if (id !== null && !list.some((p) => p.id === id)) get().clear();
  },
  select: (id) => {
    if (!findPersona(id, get().personas)) return;
    writeStoredId(id);
    set({ personaId: id });
  },
  clear: () => {
    writeStoredId(null);
    // Whoever is picked next starts at the front door, not on the page the last person was reading.
    try {
      globalThis.history?.replaceState(null, '', '/');
    } catch {
      // A window that cannot change its address keeps it; the next person then starts where this one was.
    }
    set({ personaId: null });
  },
}));
