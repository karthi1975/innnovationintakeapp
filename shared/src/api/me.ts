// GET /api/me (ARCH "API surface"): the signed-in person, their roles and what this stage can do.
import type { DomainId } from '../definitions/types.ts';

/** Switches that depend on configuration, not on the person. */
export interface Capabilities {
  /** False in a deployed stage while the only rubric is the SAMPLE one (O-3). */
  scoringAvailable: boolean;
  /** False in a deployed stage without malware scanning (D-43). */
  attachmentsAvailable: boolean;
  /** Show the "no patient information" warning on free text and uploads (O-5). */
  phiWarning: boolean;
  /** Local mock testing only: the old person picker answers the sponsor question. Absent means false; a deployed stage never sets it. */
  sponsorDirectoryForTesting?: true | undefined;
}

export interface MeResponse {
  oid: string;
  email: string;
  name: string;
  department?: string;
  /** Role strings such as 'submitter', 'ba', 'admin', 'domain:security'. */
  roles: string[];
  /** The review domains this person covers (from the `domain:<id>` roles). */
  domains: DomainId[];
  capabilities: Capabilities;
}
