export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { useEffect, type ReactNode } from 'react';
import { MockBanner } from './MockBanner.tsx';
import { PersonaPicker } from './PersonaPicker.tsx';
import { usePersonaStore } from './personaStore.ts';

/** Shows the persona picker until someone is chosen. Switching person returns here. */
export function MockAuthGate({ children }: { children: ReactNode }) {
  const personaId = usePersonaStore((s) => s.personaId);
  useEffect(() => {
    if (!personaId) document.title = '[MOCK] Pick who to be';
  }, [personaId]);
  if (!personaId) {
    return (
      <>
        <MockBanner />
        <PersonaPicker />
      </>
    );
  }
  return <>{children}</>;
}
