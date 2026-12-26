/** What the editor knows of each answer type. */
import type { FieldType } from '@intake/shared/definitions/types';

/** Plain names for the answer types (the admin never sees the type ids). */
export const TYPE_NAMES: Readonly<Record<FieldType, string>> = {
  shortText: 'Short text',
  longText: 'Long text',
  number: 'Number',
  money: 'Money (US dollars)',
  date: 'Date',
  singleChoice: 'Choose one',
  multiChoice: 'Choose any',
  yesNo: 'Yes or No',
  yesNoDescribe: 'Yes or No, then describe',
  person: 'A person',
  approvedSponsor: 'Approved sponsor (from the list)',
  moneyRange: 'Money range (US dollars)',
  table: 'Table',
};

/** Types whose answers come from a list the admin writes. */
export const HAS_OPTIONS: Readonly<Record<FieldType, boolean>> = {
  shortText: false,
  longText: false,
  number: false,
  money: false,
  date: false,
  singleChoice: true,
  multiChoice: true,
  yesNo: false,
  yesNoDescribe: false,
  person: false,
  approvedSponsor: false,
  moneyRange: false,
  table: false,
};
