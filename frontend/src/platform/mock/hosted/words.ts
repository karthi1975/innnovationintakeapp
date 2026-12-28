export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/** The words of the hosted test site (ARCH-hosted-test 5.1 and D-87). One place, so every page says the same. */
export const HOSTED_WORDS = {
  label: 'TEST SITE',
  message: 'Made-up data only. Do not enter real patient or personal information.',
  regionLabel: 'Test site notice',
  titlePrefix: '[TEST] ',
  signInHeading: 'Sign in to the test site',
  signInHelp: 'Ask the person who invited you for your user name and password.',
  expired: 'You were signed out after one hour. Sign in again to continue.',
  /** The session is over and the hour is not known to be why: signed out in another tab, or the account changed. */
  ended: 'You are signed out. Sign in again to continue.',
  kept: 'What you typed is still on this page, saved nowhere but here. Sign in as the same user to save it.',
  wrong: 'The user name or password is not right.',
  blank: 'Enter your user name and password.',
  unreachable: 'Could not reach the test site. Check your connection and try again.',
  signOut: 'Sign out of the test site',
} as const;

/** The plain message for too many wrong tries, with the wait in whole minutes (never less than one). */
export function tooManyMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil((Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 60) / 60));
  return `Too many tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`;
}
