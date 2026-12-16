/**
 * The contract both platforms satisfy. `@platform` resolves to platform/mock (local) or
 * platform/azure (production); application code imports only from `@platform`.
 */
import type { DirectoryClient } from '@intake/shared/ports/platform';
import type { ComponentType, ReactNode } from 'react';

export type Role = 'submitter' | 'ba' | 'reviewer' | 'admin';

/** Review domains. TODO(T01/T10): replace with the list exported by shared/. */
export const DOMAINS = [
  'Security',
  'Compliance',
  'Legal',
  'Architecture',
  'Data',
  'Applications/Portfolio',
  'Innovation',
  'AI',
  'Project Management',
] as const;
export type Domain = (typeof DOMAINS)[number];

export interface CurrentUser {
  id: string;
  displayName: string;
  role: Role;
  /** Overrides `ROLE_LABEL[role]` where the server's persona list names the role differently (e.g. Intake coordinator). */
  roleLabel?: string;
  /** Only reviewers have domains. */
  domains: readonly Domain[];
}

/** The words for a person's role: the server's own label when it gave one, else the built-in one. */
export const roleLabelOf = (u: { role: Role; roleLabel?: string | undefined }): string => u.roleLabel ?? ROLE_LABEL[u.role];

export const ROLE_LABEL: Record<Role, string> = {
  submitter: 'Submitter',
  ba: 'BA',
  reviewer: 'Domain reviewer',
  admin: 'Admin',
};

export interface PlatformContract {
  platformKind: 'mock' | 'azure';
  /** Renders the sign-in step when nobody is signed in, otherwise its children. */
  PlatformAuthGate: ComponentType<{ children: ReactNode }>;
  /** Persistent banner above the header. Renders nothing in a deployed build. */
  PlatformBanner: ComponentType;
  useCurrentUser: () => CurrentUser | null;
  /** Headers the api client adds to every request. */
  getRequestHeaders: () => Promise<Record<string, string>>;
  /** Called by the api client on a 401. */
  handleUnauthorized: () => void;
  /** Browser tab title for a page title. */
  platformDocumentTitle: (title: string) => string;
  /** Directory search for the person field (ADR-9). Rejects when the directory cannot be reached. */
  directoryClient: DirectoryClient;
  /** Heading shown over directory results, e.g. "Sample directory (mock)". null in a deployed build. */
  directoryLabel: string | null;
  /** Local runs can pretend the directory is down; a deployed build reports `available: false`. */
  useDirectorySimulation: () => DirectorySimulation;
  /** The local test-controls page (mock only). null in a deployed build, so the route does not exist there. */
  PlatformTestControls: ComponentType | null;
}

export interface DirectorySimulation {
  /** True only where the directory can be switched off for testing (the mock platform). */
  available: boolean;
  down: boolean;
  setDown: (down: boolean) => void;
}
