export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/** Mock platform (local runs only). Reached only through the `@platform` alias. */
import type { CurrentUser, PlatformContract } from '../types.ts';
import { MockAuthGate } from './MockAuthGate.tsx';
import { mockDirectory, useDirectorySimulation as useMockDirectorySimulation } from './directory.ts';
import { TestControls } from './controls/TestControls.tsx';
import { MockBanner } from './MockBanner.tsx';
import { findPersona, usePersonaStore } from './personaStore.ts';

export const platformKind = 'mock' as const;
export const PlatformAuthGate = MockAuthGate;
export const PlatformBanner = MockBanner;

export const useCurrentUser: PlatformContract['useCurrentUser'] = (): CurrentUser | null =>
  findPersona(usePersonaStore((s) => s.personaId), usePersonaStore((s) => s.personas));

export const getRequestHeaders: PlatformContract['getRequestHeaders'] = async () => {
  const id = usePersonaStore.getState().personaId;
  return id ? { 'X-Local-Persona': id } : {};
};

/** A 401 locally means the persona is unknown to the server: return to the picker. */
export const handleUnauthorized = (): void => usePersonaStore.getState().clear();

export const platformDocumentTitle: PlatformContract['platformDocumentTitle'] = (title) => `[MOCK] ${title}`;

export const directoryClient: PlatformContract['directoryClient'] = mockDirectory;
export const directoryLabel: PlatformContract['directoryLabel'] = 'Sample directory (mock)';
export const useDirectorySimulation: PlatformContract['useDirectorySimulation'] = useMockDirectorySimulation;
export const PlatformTestControls: PlatformContract['PlatformTestControls'] = TestControls;
