/**
 * Where the approved-sponsor field gets its list, and whether it falls back to the old directory picker.
 * The default source is the API service and the default for `directoryForTesting` is false (the approved list).
 * The shell sets `directoryForTesting` from `useMe().capabilities.sponsorDirectoryForTesting`; a test passes a fake source.
 */
import type { SponsorListDto } from '@intake/shared/api/sponsors';
import { createContext, useContext, type ReactNode } from 'react';
import { sponsorService } from '../../services/sponsorService.ts';

export interface SponsorValue {
  source: { list(): Promise<SponsorListDto> };
  /** Mock testing only: show the directory picker instead of the approved list. */
  directoryForTesting: boolean;
}

const SponsorContext = createContext<SponsorValue>({ source: sponsorService, directoryForTesting: false });

export function SponsorProvider({ value, children }: { value: SponsorValue; children: ReactNode }) {
  return <SponsorContext.Provider value={value}>{children}</SponsorContext.Provider>;
}

export const useSponsorContext = (): SponsorValue => useContext(SponsorContext);
