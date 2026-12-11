import type { AnswerValue } from '../../definitions/types.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** True when the person has given an answer. Mirrors the condition engine's `answered`; "No" is answered, blank is not. */
export function isAnswered(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'boolean') return true;
  if (!isObj(v)) return false;
  if (v['cannotAnswer'] === true) return true;
  if ('amount' in v) return typeof v['amount'] === 'number' && Number.isFinite(v['amount']);
  if ('low' in v && 'high' in v) return typeof v['low'] === 'number' && Number.isFinite(v['low']) && typeof v['high'] === 'number' && Number.isFinite(v['high']);
  if ('rows' in v) {
    return (
      Array.isArray(v['rows']) &&
      v['rows'].some((r) => isObj(r) && Object.values(r).some((c) => (typeof c === 'string' ? c.trim() !== '' : typeof c === 'number')))
    );
  }
  if ('selected' in v) {
    return (Array.isArray(v['selected']) && v['selected'].length > 0) || (typeof v['other'] === 'string' && v['other'].trim() !== '');
  }
  if ('value' in v) return typeof v['value'] === 'boolean';
  if ('displayName' in v) return typeof v['displayName'] === 'string' && v['displayName'].trim() !== '';
  return false;
}

/** Structural equality for answer values (key order does not matter). */
export function sameValue(a: AnswerValue | undefined, b: AnswerValue | undefined): boolean {
  return canonical(a) === canonical(b);
}

/** Deterministic JSON with sorted keys; undefined members are dropped, -0 equals 0. */
export function canonical(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(Object.is(v, -0) ? 0 : v) : `"num:${String(v)}"`;
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObj(v)) {
    const keys = Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return 'null';
}
