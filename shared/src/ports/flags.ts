// Misroute flags as stored items (ARCH "Data model: Misroute flag", D-46). A flag is a child of the request that
// does NOT share the root's version: raising one must never make a BA's autosave conflict (ADR-3).
import type { DomainId } from '../definitions/types.ts';
import type { IsoTimestamp } from './models.ts';

export interface FlagPerson {
  oid: string;
  name: string;
}

export interface MisrouteFlagRecord {
  id: string;
  domain: DomainId;
  reason: string;
  by: FlagPerson;
  at: IsoTimestamp;
  status: 'open' | 'resolved';
  resolution?: { kind: 'remove' | 'keep'; reason: string; by: FlagPerson; at: IsoTimestamp };
  /** The flag's own optimistic-lock counter (not the root's). */
  version: number;
}

/**
 * A flag written together with a root commit, or on its own.
 * `expectedVersion` null means "create": the write fails with `ConflictError` if the flag exists.
 * The adapter stores `version` as `expectedVersion + 1` (1 on create), whatever `flag.version` says.
 */
export interface MisrouteFlagWrite {
  flag: MisrouteFlagRecord;
  expectedVersion: number | null;
}
