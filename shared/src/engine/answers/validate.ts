// Shape validation per field type. Runs in the browser (inline errors) and on the server before a write.
// Blank/unanswered values are valid here: "required" is checked by viewComplete.
import type { QuestionId } from '../../definitions/types.ts';
import type { CannotAnswer, FollowUpQuestion, ValidatableQuestion, ValidationResult } from './types.ts';

export const DEFAULT_SHORT_TEXT_MAX = 300;
export const DEFAULT_LONG_TEXT_MAX = 20000;
export const DEFAULT_TABLE_MAX_ROWS = 10;
export const TABLE_MAX_ROWS_LIMIT = 20;

const OK: ValidationResult = { ok: true };
const bad = (message: string): ValidationResult => ({ ok: false, message });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const unit = (q: ValidatableQuestion): string => (q.constraints?.unit ? ` ${q.constraints.unit}` : '');

const EXTRA_FIELD = 'This answer has a field this question does not use. Remove it.';
/** True when the object holds no key beyond `allowed`: a stored answer is only what its type describes, so nothing else can ride along. */
const onlyKeys = (v: Record<string, unknown>, allowed: readonly string[]): boolean => Object.keys(v).every((k) => allowed.includes(k));
const TEXT_FIELD_TOO_LONG = `A detail of this answer is too long (limit ${DEFAULT_SHORT_TEXT_MAX} characters). Choose the person again.`;
const PERSON_KEYS = ['oid', 'displayName', 'mail', 'manual', 'sponsorId', 'title', 'department'] as const;
/** Every text field of a person or sponsor answer is within the short-text limit. */
const personTextTooLong = (v: Record<string, unknown>): boolean => PERSON_KEYS.some((k) => typeof v[k] === 'string' && v[k].length > DEFAULT_SHORT_TEXT_MAX);

function checkRange(q: ValidatableQuestion, n: number, what: string): ValidationResult {
  const { min, max } = q.constraints ?? {};
  if (min !== undefined && n < min) return bad(`${what} must be ${min}${unit(q)} or more. Enter a larger number.`);
  if (max !== undefined && n > max) return bad(`${what} must be ${max}${unit(q)} or less. Enter a smaller number.`);
  return OK;
}

function checkText(q: ValidatableQuestion, v: unknown, fallbackMax: number): ValidationResult {
  if (typeof v !== 'string') return bad('Enter your answer as text.');
  const max = q.constraints?.maxLength ?? fallbackMax;
  if (v.length > max) return bad(`This answer is ${v.length - max} characters too long (limit ${max}). Shorten it.`);
  return OK;
}

function isRealDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function validateMoneyRange(q: ValidatableQuestion, value: unknown): ValidationResult {
  const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  if (!isObj(value) || !finite(value['low']) || !finite(value['high'])) {
    return bad('Enter a low and a high amount in dollars, for example 2500 and 4000.');
  }
  if (!onlyKeys(value, ['low', 'high', 'currency'])) return bad(EXTRA_FIELD);
  if (value['currency'] !== 'USD') return bad('Amounts are in US dollars (USD). Enter the amounts in dollars.');
  if (value['low'] < 0 || value['high'] < 0) return bad('Amounts cannot be negative. Enter 0 or more.');
  if (value['low'] > value['high']) return bad('The low amount is higher than the high amount. Swap them or lower the low amount.');
  const low = checkRange(q, value['low'], 'The low amount');
  return low.ok ? checkRange(q, value['high'], 'The high amount') : low;
}

function validateTable(q: ValidatableQuestion, value: unknown): ValidationResult {
  const columns = q.columns ?? [];
  if (!isObj(value) || !Array.isArray(value['rows'])) return bad('Enter the table as a list of rows.');
  if (!onlyKeys(value, ['rows'])) return bad(EXTRA_FIELD);
  const rows: unknown[] = value['rows'];
  const maxRows = Math.min(q.constraints?.maxRows ?? DEFAULT_TABLE_MAX_ROWS, TABLE_MAX_ROWS_LIMIT);
  if (rows.length > maxRows) {
    return bad(`This table has ${rows.length} rows but allows ${maxRows}. Remove ${rows.length - maxRows} row${rows.length - maxRows === 1 ? '' : 's'}.`);
  }
  for (const [i, row] of rows.entries()) {
    if (!isObj(row)) return bad(`Row ${i + 1} is not valid. Re-enter it.`);
    for (const key of Object.keys(row)) {
      if (!columns.some((c) => c.id === key)) return bad(`Row ${i + 1} has a column this table does not have. Remove it.`);
    }
    for (const col of columns) {
      const cell = row[col.id];
      if (cell === undefined) continue;
      const where = `Row ${i + 1}, ${col.label}`;
      if (col.type === 'number') {
        if (typeof cell !== 'number' || !Number.isFinite(cell)) return bad(`${where}: enter a number, for example 12 or 3.5.`);
      } else {
        if (typeof cell !== 'string') return bad(`${where}: enter text.`);
        const max = col.maxLength ?? (col.type === 'longText' ? DEFAULT_LONG_TEXT_MAX : DEFAULT_SHORT_TEXT_MAX);
        if (cell.length > max) return bad(`${where}: this is ${cell.length - max} characters too long (limit ${max}). Shorten it.`);
      }
    }
  }
  return OK;
}

/** Validate one value against a question's field type and constraints. */
export function validateAnswer(q: ValidatableQuestion, value: unknown): ValidationResult {
  if (value === undefined || value === null) return OK;
  switch (q.type) {
    case 'shortText':
      return checkText(q, value, DEFAULT_SHORT_TEXT_MAX);
    case 'longText':
      return checkText(q, value, DEFAULT_LONG_TEXT_MAX);
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad('Enter a number, for example 12 or 3.5.');
      return checkRange(q, value, 'The number');
    }
    case 'money': {
      if (!isObj(value) || typeof value['amount'] !== 'number' || !Number.isFinite(value['amount'])) {
        return bad('Enter an amount in dollars, for example 2500.');
      }
      if (!onlyKeys(value, ['amount', 'currency'])) return bad(EXTRA_FIELD);
      if (value['currency'] !== 'USD') return bad('Amounts are in US dollars (USD). Enter the amount in dollars.');
      if (value['amount'] < 0) return bad('The amount cannot be negative. Enter 0 or more.');
      return checkRange(q, value['amount'], 'The amount');
    }
    case 'moneyRange':
      return validateMoneyRange(q, value);
    case 'table':
      return validateTable(q, value);
    case 'date':
      if (typeof value !== 'string' || !isRealDate(value)) return bad('Enter a real date as year-month-day, for example 2026-03-31.');
      return OK;
    case 'singleChoice': {
      if (typeof value !== 'string') return bad('Choose one of the options.');
      if (!q.options?.some((o) => o.id === value)) return bad('That choice is not one of the options. Choose one from the list.');
      return OK;
    }
    case 'multiChoice': {
      if (!isObj(value) || !Array.isArray(value['selected']) || value['selected'].some((s) => typeof s !== 'string')) {
        return bad('Choose one or more of the options.');
      }
      if (!onlyKeys(value, ['selected', 'other'])) return bad(EXTRA_FIELD);
      const selected = value['selected'] as string[];
      if (new Set(selected).size !== selected.length) return bad('An option is selected twice. Select each option once.');
      for (const s of selected) {
        if (!q.options?.some((o) => o.id === s)) return bad('One selected choice is not one of the options. Choose from the list.');
      }
      const other = value['other'];
      if (other !== undefined) {
        if (typeof other !== 'string') return bad('Write the "other" detail as text.');
        if (other.trim() !== '' && !selected.some((s) => q.options?.find((o) => o.id === s)?.allowsOtherText)) {
          return bad('Details were entered for "other" but no option that takes details is selected. Select it or clear the details.');
        }
        if (other.length > DEFAULT_SHORT_TEXT_MAX) return bad(`The "other" detail is too long (limit ${DEFAULT_SHORT_TEXT_MAX} characters). Shorten it.`);
      }
      return OK;
    }
    case 'yesNo':
      return typeof value === 'boolean' ? OK : bad('Choose Yes or No.');
    case 'yesNoDescribe': {
      if (!isObj(value) || typeof value['value'] !== 'boolean') return bad('Choose Yes or No.');
      if (!onlyKeys(value, ['value', 'describe'])) return bad(EXTRA_FIELD);
      const d = value['describe'];
      if (d !== undefined) {
        if (typeof d !== 'string') return bad('Write the description as text.');
        if (d.length > (q.constraints?.maxLength ?? DEFAULT_LONG_TEXT_MAX)) {
          return bad(`The description is too long (limit ${q.constraints?.maxLength ?? DEFAULT_LONG_TEXT_MAX} characters). Shorten it.`);
        }
      }
      return OK;
    }
    case 'person': {
      if (!isObj(value) || typeof value['displayName'] !== 'string' || value['displayName'].trim() === '') {
        return bad("Enter the person's name.");
      }
      if (!onlyKeys(value, PERSON_KEYS)) return bad(EXTRA_FIELD);
      if (personTextTooLong(value)) return bad(TEXT_FIELD_TOO_LONG);
      // Every field that may be there is short text, whatever its name: nothing of another type (a list, an object, a number) is stored.
      for (const k of ['oid', 'mail', 'title', 'department', 'sponsorId']) {
        if (value[k] !== undefined && typeof value[k] !== 'string') return bad("The person's details are not valid. Search for the person again.");
      }
      if (value['manual'] !== undefined && value['manual'] !== true) return bad("The person's details are not valid. Search for the person again.");
      return OK;
    }
    case 'approvedSponsor': {
      if (!isObj(value) || typeof value['displayName'] !== 'string' || value['displayName'].trim() === '') {
        return bad("Enter the person's name.");
      }
      const sponsorBad = 'The sponsor details are not valid. Choose the sponsor from the list again.';
      if (!onlyKeys(value, PERSON_KEYS)) return bad(EXTRA_FIELD);
      if (personTextTooLong(value)) return bad(TEXT_FIELD_TOO_LONG);
      for (const k of ['oid', 'mail', 'title', 'department']) {
        if (value[k] !== undefined && typeof value[k] !== 'string') return bad(sponsorBad);
      }
      if (value['sponsorId'] !== undefined && (typeof value['sponsorId'] !== 'string' || value['sponsorId'].trim() === '')) return bad(sponsorBad);
      if (value['manual'] !== undefined && value['manual'] !== true) return bad(sponsorBad);
      return OK;
    }
    default:
      return bad('This question has an unknown answer type. Tell the intake team.');
  }
}

export const FOLLOW_UP_ID_PREFIX = 'fu.';
export const isFollowUpId = (id: QuestionId): boolean => id.startsWith(FOLLOW_UP_ID_PREFIX);

export function isCannotAnswer(v: unknown): v is CannotAnswer {
  return isObj(v) && v['cannotAnswer'] === true && Object.keys(v).length === 1;
}

/** Follow-ups validate against their own type; "I can't answer this" is always acceptable. */
export function validateFollowUpAnswer(fu: FollowUpQuestion, value: unknown): ValidationResult {
  if (value === undefined || value === null) return OK;
  if (isObj(value) && 'cannotAnswer' in value) {
    return isCannotAnswer(value) ? OK : bad('Use the "I can\'t answer this" button, or write an answer.');
  }
  if (fu.type !== 'longText' && fu.type !== 'yesNo' && fu.type !== 'singleChoice') {
    return bad('This follow-up question has an unknown answer type. Tell the intake team.');
  }
  return validateAnswer({ label: fu.label, type: fu.type, options: fu.options }, value);
}
