export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The Virus check switch as the plain fields and delay the sample check reads (ARCH-local-mock 2.2).
import type { LocalControls } from '../controls/state.ts';
import type { SampleVirusCheckSwitches } from '../scan/SampleVirusCheck.ts';

export const SCAN_NORMAL_MS = 3000;
export const SCAN_SLOW_MS = 60_000;

export function switchedVirusCheck(controls: Pick<LocalControls, 'get' | 'set'>): { switches: SampleVirusCheckSwitches; delayMs: () => number } {
  return {
    switches: {
      get blockNext() {
        return controls.get('virusCheck') === 'blockNext';
      },
      // The check clears "block next" itself once it has blocked one upload; another value is left alone.
      set blockNext(on: boolean) {
        if (on) controls.set('virusCheck', 'blockNext');
        else if (controls.get('virusCheck') === 'blockNext') controls.set('virusCheck', 'normal');
      },
      get notAnswering() {
        return controls.get('virusCheck') === 'notAnswering';
      },
      set notAnswering(on: boolean) {
        if (on) controls.set('virusCheck', 'notAnswering');
        else if (controls.get('virusCheck') === 'notAnswering') controls.set('virusCheck', 'normal');
      },
    },
    delayMs: () => (controls.get('virusCheck') === 'slow' ? SCAN_SLOW_MS : SCAN_NORMAL_MS),
  };
}
