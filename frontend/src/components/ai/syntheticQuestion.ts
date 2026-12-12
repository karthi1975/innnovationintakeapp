import type { FieldType, Question } from '@intake/shared/definitions/types';

/** A question the screen makes up to reuse the field controls for a box that is not part of any definition (an edit, a message). */
export function boxQuestion(id: string, label: string, type: FieldType, extra: Partial<Question> = {}): Question {
  return { id, sectionId: 'ai', label, type, groups: [], ...extra };
}
