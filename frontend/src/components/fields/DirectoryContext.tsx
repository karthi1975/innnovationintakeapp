/**
 * Where the person field gets its directory. The default is the platform's client (`@platform`);
 * a test or a page may provide another. The renderer itself never fetches.
 */
import type { DirectoryClient } from '@intake/shared/ports/platform';
import { directoryClient, directoryLabel } from '@platform';
import { createContext, useContext, type ReactNode } from 'react';

export interface DirectoryValue {
  client: DirectoryClient;
  /** Heading over results, e.g. "Sample directory (mock)". */
  label: string | null;
}

const DirectoryContext = createContext<DirectoryValue>({
  client: directoryClient,
  label: directoryLabel,
});

export function DirectoryProvider({ value, children }: { value: DirectoryValue; children: ReactNode }) {
  return <DirectoryContext.Provider value={value}>{children}</DirectoryContext.Provider>;
}

export const useDirectory = (): DirectoryValue => useContext(DirectoryContext);
