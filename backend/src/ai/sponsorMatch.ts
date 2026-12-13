// Matches a name the model quoted from the submitter's description to the approved sponsor list (ARCH-approved-sponsors 3.5).
// Pure. The list is never sent to the model; this runs on the reply, so the model can never invent a sponsor.
import type { SponsorRecord } from '@intake/shared/ports/sponsors';

/** Trimmed, whitespace collapsed to single spaces, case-folded. Nothing else is forgiven (no titles, no partial names). */
export const normaliseSponsorName = (name: string): string => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The one ACTIVE sponsor whose whole name equals `name` after normalising both; null when none or more than one
 * (a tie is never guessed). Inactive sponsors are never matched.
 */
export function matchSponsor(name: string, sponsors: readonly SponsorRecord[]): SponsorRecord | null {
  const wanted = normaliseSponsorName(name);
  if (wanted === '') return null;
  const found = sponsors.filter((s) => s.active && normaliseSponsorName(s.name) === wanted);
  return found.length === 1 ? found[0]! : null;
}
