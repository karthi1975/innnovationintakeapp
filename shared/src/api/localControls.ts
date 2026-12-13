// Local-only test controls (ARCH-local-mock §2.1): the switches a tester uses on a local run.
// Served by `GET/PUT/DELETE /api/local/controls`; never part of the deployed API.

export const LOCAL_CONTROL_VALUES = {
  ai: ['normal', 'slow', 'timesOut', 'unavailable', 'rateLimited', 'unusableOutput', 'notConfigured'],
  virusCheck: ['normal', 'slow', 'notAnswering', 'blockNext'],
  uploads: ['available', 'off'],
  scoring: ['allowed', 'off'],
  directory: ['up', 'down'],
  sponsorPicker: ['approvedList', 'directory'],
} as const;

export type LocalControlId = keyof typeof LOCAL_CONTROL_VALUES;
export type LocalControlValue<K extends LocalControlId = LocalControlId> = (typeof LOCAL_CONTROL_VALUES)[K][number];

/** The value that means "off" (first in each list). */
export const LOCAL_CONTROL_OFF: { readonly [K in LocalControlId]: LocalControlValue<K> } = {
  ai: 'normal',
  virusCheck: 'normal',
  uploads: 'available',
  scoring: 'allowed',
  directory: 'up',
  sponsorPicker: 'approvedList',
};

export type LocalControlSwitches = { [K in LocalControlId]: LocalControlValue<K> };

/** Response of GET, PUT and DELETE `/api/local/controls`. */
export interface LocalControlsDto {
  switches: LocalControlSwitches;
  /** Number of switches not at their off value. */
  onCount: number;
}

/** Body of PUT `/api/local/controls`. */
export interface LocalControlSetRequest {
  switch: string;
  value: string;
}

/** Response of GET `/api/local/status`: the read-only lines on the controls page. Yes or no only; the key itself is never sent. */
export interface LocalStatusDto {
  /** Whether the AI key was found in the local settings file. */
  aiKeyFound: boolean;
  /** Whether the published request type carries the labelled sample set-up of IT-domain requirements. */
  sampleSetup: boolean;
  /** The version of the request type that holds the sample set-up. Absent when it is off. */
  sampleSetupVersion?: number;
}

/** One path a tester can jump to (ARCH-local-mock 2.4). Served by `GET /api/local/paths`; never part of the deployed API. */
export interface LocalPathDto {
  /** A short stable id: P01, P02, ... The test guide uses the same ids. */
  id: string;
  /** What the tester will try, in plain words. */
  title: string;
  /** Who to switch to first. */
  persona: { id: string; name: string };
  /** The app link to open once switched, e.g. `/submissions/<id>/workspace`. */
  link: string;
  /** The sample request it opens, when it opens one. */
  requestTitle?: string;
  /** What to know before starting, e.g. that the step needs the AI key. */
  note?: string;
}

/** Response of GET `/api/local/paths`. */
export interface LocalPathsDto {
  items: LocalPathDto[];
}
