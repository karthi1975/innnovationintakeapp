// Narrowing helpers: an answer arrives as the AnswerValue union and each control reads its own shape.
import type { MoneyAnswer, MoneyRangeAnswer, TableAnswer, MultiChoiceAnswer, PersonAnswer, YesNoDescribeAnswer } from '@intake/shared/definitions/types';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const asText = (v: unknown): string => (typeof v === 'string' ? v : '');
export const asNumber = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
export const asBool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
export const asMoney = (v: unknown): MoneyAnswer | undefined =>
  isObj(v) && typeof v['amount'] === 'number' ? (v as unknown as MoneyAnswer) : undefined;
export const asMulti = (v: unknown): MultiChoiceAnswer | undefined =>
  isObj(v) && Array.isArray(v['selected']) ? (v as unknown as MultiChoiceAnswer) : undefined;
export const asYesNoDescribe = (v: unknown): YesNoDescribeAnswer | undefined =>
  isObj(v) && typeof v['value'] === 'boolean' ? (v as unknown as YesNoDescribeAnswer) : undefined;
export const asPerson = (v: unknown): PersonAnswer | undefined =>
  isObj(v) && typeof v['displayName'] === 'string' ? (v as unknown as PersonAnswer) : undefined;
export const asMoneyRange = (v: unknown): MoneyRangeAnswer | undefined =>
  isObj(v) && typeof v['low'] === 'number' && typeof v['high'] === 'number' ? (v as unknown as MoneyRangeAnswer) : undefined;
export const asTable = (v: unknown): TableAnswer | undefined => (isObj(v) && Array.isArray(v['rows']) ? (v as unknown as TableAnswer) : undefined);
