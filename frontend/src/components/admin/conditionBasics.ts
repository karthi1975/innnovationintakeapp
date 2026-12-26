/** Small readers shared by the rule builder's model and its words (the shape of a condition, never a field type by name). */
export const OPERATOR_TEXT: Readonly<Record<string, string>> = {
  yes: 'is Yes',
  no: 'is No',
  is: 'is',
  isExactly: 'is exactly',
  isOn: 'is on',
  oneOf: 'is one of',
  includes: 'includes',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  answered: 'has been answered',
};

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const opKeys = (c: unknown): string[] => (isObj(c) ? Object.keys(c).filter((k) => k !== 'label') : []);
export const refOf = (r: unknown): { ref: string; fact: boolean } | null =>
  isObj(r) && typeof r['answer'] === 'string' ? { ref: r['answer'], fact: false } : isObj(r) && typeof r['fact'] === 'string' ? { ref: r['fact'], fact: true } : null;
