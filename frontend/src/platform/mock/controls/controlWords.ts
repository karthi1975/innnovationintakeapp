export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import type { LocalControlId } from '@intake/shared/api/localControls';

export interface ControlOptionWords {
  label: string;
  hint?: string;
}

export interface ControlWords {
  name: string;
  /** One line on what the switch simulates. */
  about: string;
  options: Readonly<Record<string, ControlOptionWords>>;
}

/** The wording of each switch and value (ARCH-local-mock 2.1). The first value of each switch is "off". */
export const CONTROL_WORDS: Readonly<Record<LocalControlId, ControlWords>> = {
  ai: {
    name: 'AI',
    about: 'Makes AI help fail or wait. Applies to jobs started after the change. It never makes up AI content.',
    options: {
      normal: { label: 'Normal' },
      slow: { label: 'Slow', hint: 'waits 20 seconds, then the real call' },
      timesOut: { label: 'Times out', hint: 'waits 95 seconds, then stops' },
      unavailable: { label: 'Unavailable' },
      rateLimited: { label: 'Rate limited' },
      unusableOutput: { label: 'Unusable output' },
      notConfigured: { label: 'Not configured' },
    },
  },
  virusCheck: {
    name: 'Virus check',
    about: 'Changes how the sample virus check treats uploaded files.',
    options: {
      normal: { label: 'Normal', hint: '3 seconds' },
      slow: { label: 'Slow', hint: '60 seconds' },
      notAnswering: { label: 'Not answering' },
      blockNext: { label: 'Block the next upload' },
    },
  },
  uploads: {
    name: 'Uploads',
    about: 'Turns file uploads off, as in a deployed stage without scanning.',
    options: {
      available: { label: 'Available' },
      off: { label: 'Off', hint: 'as in a deployed stage without scanning' },
    },
  },
  scoring: {
    name: 'Scoring',
    about: 'Turns scoring off, as in a deployed stage.',
    options: {
      allowed: { label: 'Allowed', hint: 'sample rubric' },
      off: { label: 'Off', hint: 'as in a deployed stage' },
    },
  },
  directory: {
    name: 'Directory',
    about: 'Pretends the people directory is down. Applies to this browser only.',
    options: {
      up: { label: 'Up' },
      down: { label: 'Down' },
    },
  },
  sponsorPicker: {
    name: 'Sponsor picker',
    about:
      'Changes how the sponsor question is answered on this local run. The approved list is how the app works for real. Directory search is the old picker, kept for testing only.',
    options: {
      approvedList: { label: 'Approved list' },
      directory: { label: 'Directory search (mock testing only)' },
    },
  },
};
