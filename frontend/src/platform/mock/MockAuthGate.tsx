export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { MockBanner } from './MockBanner.tsx';
import { PersonaPicker } from './PersonaPicker.tsx';
import { personasFromServer, type ServerPersona } from './personas.ts';
import { usePersonaStore } from './personaStore.ts';
import { get } from '../../services/api.ts';

/**
 * Shows the persona picker until someone is chosen. Switching person returns here, and every time the person
 * changes the whole query cache is emptied (before anything is drawn for the next person), so no nav, list or
 * request fetched for the person before is ever shown to the one after.
 */
export function MockAuthGate({
  children,
  banner = <MockBanner />,
  titlePrefix = '[MOCK] ',
}: {
  children: ReactNode;
  /** What to draw above the picker. The hosted site passes its own banner. */
  banner?: ReactNode;
  titlePrefix?: string;
}) {
  const personaId = usePersonaStore((s) => s.personaId);
  const queryClient = useQueryClient();
  useEffect(
    () =>
      usePersonaStore.subscribe((state, before) => {
        if (state.personaId !== before.personaId) queryClient.clear();
      }),
    [queryClient],
  );
  // The people the server offers under its seed profile. When it cannot be read, the built-in list stays.
  useEffect(() => {
    let live = true;
    get<{ items: ServerPersona[] }>('/local/personas')
      .then((r) => {
        const list = personasFromServer(r.items);
        if (live && list) usePersonaStore.getState().setPersonas(list);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!personaId) document.title = `${titlePrefix}Pick who to be`;
  }, [personaId, titlePrefix]);
  if (!personaId) {
    return (
      <>
        {banner}
        <PersonaPicker />
      </>
    );
  }
  return <>{children}</>;
}
