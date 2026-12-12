/**
 * Azure AD platform: STUB. Real MSAL sign-in and the Microsoft Graph directory arrive in T32.
 * Contains no mock or local-only code and no sentinel.
 */
import type { PlatformContract } from '../types.ts';
import { AzureAuthGate } from './AzureAuthGate.tsx';

export const platformKind = 'azure' as const;
export const PlatformAuthGate = AzureAuthGate;
export const PlatformBanner = (): null => null;
export const useCurrentUser: PlatformContract['useCurrentUser'] = () => null;
export const getRequestHeaders: PlatformContract['getRequestHeaders'] = async () => ({});
export const handleUnauthorized = (): void => {};
export const platformDocumentTitle: PlatformContract['platformDocumentTitle'] = (title) => title;

/** STUB until T32 (Microsoft Graph): the directory reports "unavailable", so the person field falls back to typing. */
export const directoryClient: PlatformContract['directoryClient'] = {
  search: () => Promise.reject(new Error('The directory is not available yet.')),
  me: () => Promise.reject(new Error('The directory is not available yet.')),
};
export const directoryLabel: PlatformContract['directoryLabel'] = null;
/** No local test controls in a deployed build: the route is not added. */
export const PlatformTestControls: PlatformContract['PlatformTestControls'] = null;
const NO_SIMULATION = { available: false, down: false, setDown: (): void => {} };
export const useDirectorySimulation: PlatformContract['useDirectorySimulation'] = () => NO_SIMULATION;
