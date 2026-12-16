// Carry-forward (D-13, D-31, D-32): computed when read; nothing is stored until a person confirms.
import type { AnswerValue, Definition, Literal, Question } from '../../definitions/types.ts';
import { resolveVisibility, type EffectiveOptions } from './effective.ts';
import type { AnswerMap, AnswerMetaMap, CarriedValue } from './types.ts';
import { isAnswered, sameValue } from './value.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function scalar(v: AnswerValue | undefined): Literal | undefined {
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (isObj(v) && typeof v['value'] === 'boolean' && !('selected' in v)) return v['value'];
  return undefined;
}

/**
 * The description a `describeFrom` carry takes from its follow-up: the visible text answer, trimmed, or ''
 * when there is none. Read from the effective answers, so a hidden follow-up's stored value is not carried.
 */
export function carriedDescription(cf: NonNullable<Question['carryForward']>, effective: Record<string, AnswerValue>): string {
  if (cf.describeFrom === undefined || cf.map !== 'toYesNoDescribe') return '';
  const text = effective[cf.describeFrom];
  return typeof text === 'string' ? text.trim() : '';
}

/**
 * The value a mapping gives for a source answer, or undefined when the value does not carry.
 * `describe` is the follow-up text of a `describeFrom` carry; only `toYesNoDescribe` uses it.
 */
export function mapCarried(map: NonNullable<Question['carryForward']>['map'], source: AnswerValue | undefined, describe = ''): AnswerValue | undefined {
  if (!isAnswered(source)) return undefined;
  if (map === 'identity') return source;
  if (map === 'toYesNoDescribe') {
    // A boolean carries as is. A single choice carries `yes` and `no` only: `unsure` is not an answer to carry (ARCH-ai-routing-adds §2A.2).
    const flag = typeof source === 'boolean' ? source : source === 'yes' ? true : source === 'no' ? false : undefined;
    return flag === undefined ? undefined : { value: flag, ...(describe !== '' ? { describe } : {}) };
  }
  const s = scalar(source);
  if (s === undefined) return undefined;
  return map.find((m) => m.when === s)?.value;
}

/**
 * Carried values for every visible question that has `carryForward`.
 * - no answer yet, mapping yields a value: 'suggested' (not an answer, never routed);
 * - answered with meta.source 'carriedConfirmed': 'confirmed', or 'sourceChanged' when the source's
 *   current value differs from `meta.carriedFrom` (or the source no longer has the value), or, with
 *   `describeFrom`, when the follow-up text differs from `meta.carriedDescribeFrom`;
 * - answered another way (typed, AI): no entry, the person's answer stands.
 * Sources are read from the effective answers, so a hidden source carries nothing.
 */
export function carriedValues(
  def: Pick<Definition, 'questions'>,
  answers: AnswerMap,
  meta: AnswerMetaMap = {},
  opts: EffectiveOptions = {},
): CarriedValue[] {
  const { visible, answers: effective } = resolveVisibility(def, answers, opts);
  const out: CarriedValue[] = [];
  for (const q of def.questions) {
    const cf = q.carryForward;
    if (!cf || !visible.has(q.id)) continue;
    const source = effective[cf.from];
    const description = carriedDescription(cf, effective);
    const suggested = mapCarried(cf.map, source, description);
    const own = effective[q.id];
    if (!isAnswered(own)) {
      if (suggested !== undefined) {
        out.push({ targetId: q.id, sourceId: cf.from, status: 'suggested', suggested, note: 'Carried from your earlier answer. Confirm it or change it.' });
      }
      continue;
    }
    const m = meta[q.id];
    if (m?.source !== 'carriedConfirmed') continue;
    // A `describeFrom` carry also depends on the follow-up text it took (none recorded = none carried).
    const changed = !sameValue(source, m.carriedFrom) || (cf.describeFrom !== undefined && description !== (m.carriedDescribeFrom ?? '').trim());
    out.push({
      targetId: q.id,
      sourceId: cf.from,
      status: changed ? 'sourceChanged' : 'confirmed',
      suggested,
      note: changed ? 'The earlier answer changed since you confirmed this. Check this answer again.' : 'Confirmed.',
    });
  }
  return out;
}
