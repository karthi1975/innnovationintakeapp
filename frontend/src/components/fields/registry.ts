/**
 * The field registry: the ONE place that maps a field type to its control (and to how its value
 * reads as text). Adding a field type is one entry here. Nothing else may switch on `question.type`.
 * Typed as a Record over `FieldType`, so a missing or extra entry fails to compile; a test iterates
 * `FIELD_TYPES` for the same guarantee at runtime.
 */
import type { FieldType, Question } from '@intake/shared/definitions/types';
import { isCannotAnswer } from '@intake/shared/engine/answers/index';
import { AppChoiceField, formatChoice } from './AppChoiceField.tsx';
import { AppDateField, formatDate } from './AppDateField.tsx';
import { AppMoneyField, formatMoney } from './AppMoneyField.tsx';
import { AppMoneyRangeField, formatMoneyRange } from './AppMoneyRangeField.tsx';
import { AppMultiChoiceField, formatMulti } from './AppMultiChoiceField.tsx';
import { AppNumberField, formatNumber } from './AppNumberField.tsx';
import { AppPersonField, formatPerson } from './AppPersonField.tsx';
import { AppSponsorField, formatSponsor } from './AppSponsorField.tsx';
import { AppTableField, formatTable } from './AppTableField.tsx';
import { AppTextAreaField } from './AppTextAreaField.tsx';
import { AppTextField, formatText } from './AppTextField.tsx';
import { AppYesNoDescribeField, formatYesNoDescribe } from './AppYesNoDescribeField.tsx';
import { AppYesNoField, formatYesNo } from './AppYesNoField.tsx';
import type { FieldRegistryEntry } from './types.ts';

export const FIELD_REGISTRY: Readonly<Record<FieldType, FieldRegistryEntry>> = {
  shortText: { Control: AppTextField, format: formatText },
  longText: { Control: AppTextAreaField, format: formatText },
  number: { Control: AppNumberField, format: formatNumber },
  money: { Control: AppMoneyField, format: formatMoney },
  date: { Control: AppDateField, format: formatDate },
  singleChoice: { Control: AppChoiceField, format: formatChoice },
  multiChoice: { Control: AppMultiChoiceField, format: formatMulti },
  yesNo: { Control: AppYesNoField, format: formatYesNo },
  yesNoDescribe: { Control: AppYesNoDescribeField, format: formatYesNoDescribe },
  person: { Control: AppPersonField, format: formatPerson },
  approvedSponsor: { Control: AppSponsorField, format: formatSponsor },
  moneyRange: { Control: AppMoneyRangeField, format: formatMoneyRange },
  table: { Control: AppTableField, format: formatTable },
};

export const fieldEntry = (type: FieldType): FieldRegistryEntry => FIELD_REGISTRY[type];

/** An answer as plain text ("" when unanswered). */
/** How a follow-up answered with "I can't answer this" reads. */
export const CANNOT_ANSWER_TEXT = "I can't answer this";

export const formatAnswer = (question: Question, value: Parameters<FieldRegistryEntry['format']>[1] | undefined): string =>
  value === undefined ? '' : isCannotAnswer(value) ? CANNOT_ANSWER_TEXT : FIELD_REGISTRY[question.type].format(question, value);
