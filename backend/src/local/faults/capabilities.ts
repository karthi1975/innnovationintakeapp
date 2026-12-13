export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Capabilities that read the Uploads and Scoring switches each time they are read (ARCH-local-mock 2.1), so use-cases are unchanged.
import type { Capabilities } from '@intake/shared/api/me';
import type { LocalControls } from '../controls/state.ts';

export function switchedCapabilities(controls: Pick<LocalControls, 'get'>): Capabilities {
  return {
    get scoringAvailable() {
      return controls.get('scoring') === 'allowed';
    },
    get attachmentsAvailable() {
      return controls.get('uploads') === 'available';
    },
    // The "no patient information" warning stays on in a local run (O-5).
    phiWarning: true,
    // Present only while the Sponsor picker switch says directory (mock testing only).
    get sponsorDirectoryForTesting() {
      return controls.get('sponsorPicker') === 'directory' ? (true as const) : undefined;
    },
  };
}
