/** Small words the admin pages share. */

/** "1 question", "2 questions". */
export const countOf = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The author stored for a version the app published itself when it was first set up. */
const SEED = 'system:seed';
export const isFromSetup = (by: string): boolean => by === SEED;
/** Who published a version. The one the app came with has no person as its author. */
export const authorWords = (by: string): string => (isFromSetup(by) ? 'Set up with the app' : by);
