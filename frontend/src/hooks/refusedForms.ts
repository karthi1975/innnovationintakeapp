/**
 * refusedForms: why a form of the page was refused, kept until that form itself saves. A page can save two forms (the reply page): when the other one
 * saves meanwhile, the reason of the first is still true. `show` gets what is to be said now.
 */
import type { QuestionId } from '@intake/shared/definitions/types';

export interface RefusedForms {
  refuse: (form: string, text: string, fields: Record<QuestionId, string>) => void;
  saved: (form: string) => void;
}

export function refusedForms(show: (text: string | null, fields: Record<QuestionId, string>) => void): RefusedForms {
  const reasons = new Map<string, { text: string; fields: Record<QuestionId, string> }>();
  const tell = (): void => {
    const all = [...reasons.values()];
    show(all.at(-1)?.text ?? null, Object.fromEntries(all.flatMap((r) => Object.entries(r.fields))));
  };
  return {
    refuse: (form, text, fields) => {
      reasons.set(form, { text, fields });
      tell();
    },
    saved: (form) => {
      reasons.delete(form);
      tell();
    },
  };
}
