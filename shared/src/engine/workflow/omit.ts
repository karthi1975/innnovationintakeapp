/** A copy of `o` without the given keys (they must be optional on the type, so the result stays valid). */
export function omit<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...o } as Partial<T>;
  for (const k of keys) delete copy[k];
  return copy as Omit<T, K>;
}
