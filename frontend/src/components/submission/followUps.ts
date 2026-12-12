/**
 * The reply to a request for information is the `infoResponse` view plus the request's own follow-up
 * questions (D-40, D-44). Follow-ups belong to the request, not to the definition, so they are added to a
 * copy of the definition here and then rendered by the same renderer and field registry as everything else.
 */
import type { SubmitterView } from '@intake/shared/policy/project';
import type { AnswerValue, Question, View } from '@intake/shared/definitions/types';
import type { FormDefinition } from '../renderer/types.ts';

type FollowUp = NonNullable<SubmitterView['infoRequest']>['followUps'][number];

const FOLLOW_UP_TYPES = { longText: 'longText', yesNo: 'yesNo', singleChoice: 'singleChoice' } as const;

export function withFollowUps(def: FormDefinition, viewId: string, followUps: readonly FollowUp[]): FormDefinition {
  const view = def.views.find((v) => v.id === viewId);
  if (!view || followUps.length === 0) return def;
  const sectionId = def.questions.find((q) => view.questionIds.includes(q.id))?.sectionId ?? def.sections[0]?.id ?? 'info';
  const added: Question[] = followUps.flatMap((f) => {
    const type = FOLLOW_UP_TYPES[f.type as keyof typeof FOLLOW_UP_TYPES];
    if (!type) return [];
    return [
      {
        id: f.id,
        sectionId,
        label: f.label,
        ...(f.help ? { help: f.help } : {}),
        caption: f.note,
        type,
        ...(f.options ? { options: f.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
        groups: [],
        required: true,
      },
    ];
  });
  const next: View = { ...view, questionIds: [...view.questionIds, ...added.map((q) => q.id)] };
  return { ...def, questions: [...def.questions, ...added], views: def.views.map((v) => (v.id === viewId ? next : v)) };
}

/** The value of a follow-up answered with "I can't answer this". The server takes it for follow-up ids only. */
export const CANNOT_ANSWER = { cannotAnswer: true } as unknown as AnswerValue;
